//! CurseForge v1 provider. Needs the user's own API key, stored encrypted.
use crate::error::{err, AppError, Result};
use crate::{cache, http, logger, secure, util};
use serde_json::{json, Value};

const API: &str = "https://api.curseforge.com/v1";
const KEY_NAME: &str = "curseforge-api-key";
pub const JAVA_GAME: i64 = 432;
const BEDROCK_GAME: i64 = 78022;
pub const CLASS_IDS: [(&str, i64); 6] = [("mod", 6), ("modpack", 4471), ("resourcepack", 12), ("map", 17), ("shader", 6552), ("datapack", 6945)];

fn loader_id(loader: &str) -> Option<i64> {
    match loader {
        "forge" => Some(1),
        "fabric" => Some(4),
        "quilt" => Some(5),
        "neoforge" => Some(6),
        _ => None,
    }
}

fn loader_name(id: i64) -> Option<&'static str> {
    match id {
        1 => Some("forge"),
        4 => Some("fabric"),
        5 => Some("quilt"),
        6 => Some("neoforge"),
        _ => None,
    }
}

fn key() -> Result<String> {
    secure::get_secret(KEY_NAME)
        .ok_or_else(|| AppError::new("CF_NO_KEY", tr!("CurseForge necesita una clave personal. Añade la tuya en Ajustes → Fuentes de contenido.", "CurseForge requires a personal API key. Add yours in Settings → Content sources.")))
}

pub fn configured() -> bool {
    secure::get_secret(KEY_NAME).is_some()
}

async fn fetch(path: &str, body: Option<&Value>) -> Result<Value> {
    let key = key()?;
    match http::json(&format!("{API}{path}"), &[("x-api-key", key.as_str())], body, 25).await {
        Err(e) if e.code == "FORBIDDEN" => err("CF_KEY_INVALID", tr!("CurseForge rechazó la clave. Genera una nueva en console.curseforge.com y vuelve a intentarlo.", "CurseForge rejected the API key. Generate a new key at console.curseforge.com and try again.")),
        other => other,
    }
}

async fn validate(key: &str) -> std::result::Result<(), String> {
    match http::json(&format!("{API}/games?pageSize=1"), &[("x-api-key", key)], None, 20).await {
        Ok(_) => Ok(()),
        Err(e) if e.code == "FORBIDDEN" => Err("The API key was rejected. Create a key at console.curseforge.com and paste it again.".to_string()),
        Err(e) => Err(e.message),
    }
}

pub async fn status(force: bool) -> Value {
    if !force {
        if let Some(hit) = cache::get("cf:status", 300) {
            return hit;
        }
    }
    let value = match secure::get_secret(KEY_NAME) {
        None => json!({ "configured": false, "valid": null }),
        Some(key) => match validate(&key).await {
            Ok(()) => json!({ "configured": true, "valid": true }),
            Err(message) => json!({ "configured": true, "valid": false, "message": message }),
        },
    };
    cache::put("cf:status", &value);
    value
}

pub async fn save_key(input: &str) -> Result<Value> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Ok(json!({ "configured": false, "valid": false, "message": tr!("Introduce una API key de CurseForge.", "Enter a CurseForge API key.") }));
    }
    if let Err(message) = validate(trimmed).await {
        return Ok(json!({ "configured": configured(), "valid": false, "message": message }));
    }
    secure::set_secret(KEY_NAME, Some(trimmed))?;
    cache::clear("cf:");
    logger::info("CurseForge API key configured");
    Ok(json!({ "configured": true, "valid": true }))
}

pub fn clear_key() -> Result<()> {
    secure::set_secret(KEY_NAME, None)?;
    cache::clear("cf:");
    Ok(())
}

fn bedrock_kind(name: &str) -> Option<&'static str> {
    let name = name.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| name.contains(w));
    if has(&["behavior", "behaviour"]) {
        Some("behaviorpack")
    } else if has(&["resource", "texture"]) {
        Some("resourcepack")
    } else if has(&["skin"]) {
        Some("skin")
    } else if has(&["world", "map"]) {
        Some("map")
    } else if has(&["addon", "add-on", "mod"]) {
        Some("addon")
    } else {
        None
    }
}

fn list(value: &Value) -> Vec<Value> {
    value.as_array().cloned().unwrap_or_default()
}

async fn categories(classes_only: bool) -> Vec<Value> {
    let path = format!("/categories?gameId={BEDROCK_GAME}{}", if classes_only { "&classesOnly=true" } else { "" });
    let key = format!("cf:{path}");
    if let Some(hit) = cache::get(&key, 1800) {
        return list(&hit);
    }
    match fetch(&path, None).await {
        Ok(response) => {
            cache::put(&key, &response["data"]);
            list(&response["data"])
        }
        Err(_) => Vec::new(),
    }
}

fn kind_for_mod(item: &Value, classes: &[Value]) -> &'static str {
    let class_id = item["classId"].as_i64();
    if item["gameId"].as_i64() == Some(JAVA_GAME) {
        return CLASS_IDS.iter().find(|(_, id)| Some(*id) == class_id).map(|(kind, _)| *kind).unwrap_or("mod");
    }
    classes
        .iter()
        .find(|c| class_id.is_some() && c["id"].as_i64() == class_id)
        .and_then(|c| bedrock_kind(c["name"].as_str().unwrap_or("")))
        .or_else(|| item["categories"].as_array().into_iter().flatten().find_map(|c| bedrock_kind(c["name"].as_str().unwrap_or(""))))
        .unwrap_or("addon")
}

fn project_url(kind: &str, slug: &str, game: i64) -> String {
    if game == BEDROCK_GAME {
        let section = match kind {
            "map" => "worlds",
            "skin" => "skins",
            _ => "addons",
        };
        return format!("https://www.curseforge.com/minecraft-bedrock/{section}/{slug}");
    }
    let section = match kind {
        "resourcepack" => "texture-packs",
        "shader" => "shaders",
        "map" => "worlds",
        "modpack" => "modpacks",
        "datapack" => "data-packs",
        _ => "mc-mods",
    };
    format!("https://www.curseforge.com/minecraft/{section}/{slug}")
}

fn index_loaders(item: &Value) -> Vec<&'static str> {
    let mut loaders: Vec<&str> = list(&item["latestFilesIndexes"]).iter().filter_map(|i| loader_name(i["modLoader"].as_i64()?)).collect();
    loaders.sort();
    loaders.dedup();
    if loaders.len() > 1 {
        loaders.retain(|l| *l != "forge");
    }
    loaders
}

fn index_versions(item: &Value) -> Vec<String> {
    let mut seen = Vec::new();
    for entry in list(&item["latestFilesIndexes"]) {
        if let Some(v) = entry["gameVersion"].as_str().filter(|v| v.starts_with(|c: char| c.is_ascii_digit())) {
            if !seen.iter().any(|s| s == v) {
                seen.push(v.to_string());
            }
        }
    }
    seen
}

/// Fields shared by search hits and project pages.
fn summary(item: &Value, kind: &str) -> Value {
    let authors: Vec<String> = list(&item["authors"]).iter().filter_map(|a| a["name"].as_str().map(str::to_string)).collect();
    let names: Vec<String> = list(&item["categories"]).iter().filter_map(|c| c["name"].as_str().map(str::to_string)).collect();
    let game = item["gameId"].as_i64().unwrap_or(JAVA_GAME);
    let slug = item["slug"].as_str().unwrap_or("");
    let modified = item["dateModified"].as_str().or(item["dateReleased"].as_str()).map(str::to_string).unwrap_or_else(util::now_iso);
    json!({
        "provider": "curseforge", "id": item["id"].to_string(), "slug": slug, "title": item["name"],
        "author": if authors.is_empty() { "CurseForge".to_string() } else { authors.join(", ") },
        "description": item["summary"].as_str().unwrap_or(""),
        "iconUrl": item["logo"]["thumbnailUrl"].as_str().or(item["logo"]["url"].as_str()),
        "downloads": item["downloadCount"].as_f64().unwrap_or(0.0) as i64, "categories": names,
        "gameVersions": index_versions(item), "loaders": index_loaders(item), "kind": kind, "projectType": kind,
        "dateModified": modified,
        "url": item["links"]["websiteUrl"].as_str().map(str::to_string).unwrap_or_else(|| project_url(kind, slug, game))
    })
}

async fn game_versions() -> Vec<String> {
    match fetch(&format!("/games/{BEDROCK_GAME}/versions"), None).await {
        Ok(response) => {
            let mut out: Vec<String> = Vec::new();
            for entry in list(&response["data"]) {
                if let Some(name) = entry["name"].as_str().map(str::trim).filter(|n| !n.is_empty()) {
                    if !out.iter().any(|v| v == name) {
                        out.push(name.to_string());
                    }
                }
            }
            out.truncate(40);
            out
        }
        Err(_) => Vec::new(),
    }
}

pub async fn bedrock_versions() -> Vec<String> {
    game_versions().await
}

pub async fn search(query: &Value) -> Result<Value> {
    key()?;
    let bedrock = query["edition"] == "bedrock";
    let game = if bedrock { BEDROCK_GAME } else { JAVA_GAME };
    let cache_key = format!("cf:search:{query}");
    if let Some(hit) = cache::get(&cache_key, 60) {
        return Ok(hit);
    }
    let limit = query["limit"].as_i64().unwrap_or(20).clamp(1, 50);
    let offset = query["offset"].as_i64().unwrap_or(0).max(0);
    let sort = match query["sort"].as_str() {
        Some("downloads") => 6,
        Some("newest") => 11,
        Some("updated") => 3,
        _ => 2,
    };
    let kind = query["kind"].as_str().unwrap_or("all");
    let mut params = vec![
        ("gameId".to_string(), game.to_string()),
        ("index".to_string(), offset.to_string()),
        ("pageSize".to_string(), limit.to_string()),
        ("sortField".to_string(), sort.to_string()),
        ("sortOrder".to_string(), "desc".to_string()),
    ];
    let text = query["query"].as_str().unwrap_or("").trim();
    if !text.is_empty() {
        params.push(("searchFilter".into(), text.into()));
    }
    if let Some(version) = query["gameVersion"].as_str().filter(|v| !v.is_empty()) {
        params.push(("gameVersion".into(), version.into()));
    }
    if kind == "mod" || kind == "modpack" {
        if let Some(id) = query["loader"].as_str().and_then(loader_id) {
            params.push(("modLoaderType".into(), id.to_string()));
        }
    }
    let mut filter = (kind != "all").then_some(kind);
    if kind != "all" {
        if !bedrock {
            if let Some((_, id)) = CLASS_IDS.iter().find(|(k, _)| *k == kind) {
                params.push(("classId".into(), id.to_string()));
            }
        } else {
            let classes = categories(true).await;
            let matches = |c: &Value| bedrock_kind(c["name"].as_str().unwrap_or("")) == Some(kind);
            if let Some(class) = classes.iter().find(|c| matches(c)) {
                params.push(("classId".into(), class["id"].to_string()));
            } else {
                let ids: Vec<i64> = categories(false).await.iter().filter(|c| c["isClass"] != true && matches(c)).filter_map(|c| c["id"].as_i64()).take(10).collect();
                if ids.is_empty() {
                    filter = None;
                } else {
                    params.push(("categoryIds".into(), serde_json::to_string(&ids)?));
                }
            }
        }
    }
    let url = reqwest::Url::parse_with_params("https://x.invalid/mods/search", &params).map_err(|e| AppError::new("UNKNOWN", e.to_string()))?;
    let response = fetch(&format!("/mods/search?{}", url.query().unwrap_or("")), None).await?;
    let classes = if bedrock { categories(true).await } else { Vec::new() };
    let hits: Vec<Value> = list(&response["data"])
        .iter()
        .map(|item| summary(item, filter.unwrap_or_else(|| kind_for_mod(item, &classes))))
        .collect();
    let mut result = json!({
        "total": response["pagination"]["totalCount"].as_i64().unwrap_or(hits.len() as i64),
        "offset": response["pagination"]["index"].as_i64().unwrap_or(offset),
        "limit": response["pagination"]["pageSize"].as_i64().unwrap_or(limit),
        "hits": hits, "provider": "curseforge", "edition": query["edition"]
    });
    if bedrock {
        result["suggestedVersions"] = json!(game_versions().await);
    }
    cache::put(&cache_key, &result);
    Ok(result)
}

pub async fn raw_mod(id: &str) -> Result<Value> {
    let Ok(numeric) = id.parse::<i64>() else { return err("PROJECT_NOT_FOUND", tr!("Identificador de proyecto de CurseForge no válido.", "Invalid CurseForge project id.")) };
    let key = format!("cf:mod:{numeric}");
    if let Some(hit) = cache::get(&key, 300) {
        return Ok(hit);
    }
    let response = fetch(&format!("/mods/{numeric}"), None).await?;
    if !response["data"]["id"].is_number() {
        return err("PROJECT_NOT_FOUND", tr!("No se encontró este proyecto de CurseForge.", "This CurseForge project could not be found."));
    }
    cache::put(&key, &response["data"]);
    Ok(response["data"].clone())
}

pub async fn project(id: &str) -> Result<Value> {
    let item = raw_mod(id).await?;
    let key = format!("cf:project:{}", item["id"]);
    if let Some(hit) = cache::get(&key, 300) {
        return Ok(hit);
    }
    let description = fetch(&format!("/mods/{}/description", item["id"]), None).await.map(|r| r["data"].clone()).unwrap_or(Value::Null);
    let classes = if item["gameId"].as_i64() == Some(BEDROCK_GAME) { categories(true).await } else { Vec::new() };
    let kind = kind_for_mod(&item, &classes);
    let gallery: Vec<Value> = list(&item["screenshots"])
        .iter()
        .filter_map(|s| {
            let url = s["url"].as_str().or(s["thumbnailUrl"].as_str())?;
            Some(json!({ "url": url, "title": s["title"], "featured": s["description"] == "featured" }))
        })
        .collect();
    let mut mapped = summary(&item, kind);
    mapped["body"] = json!(description.as_str().unwrap_or(""));
    mapped["bodyFormat"] = json!("html");
    mapped["gallery"] = json!(gallery);
    mapped["published"] = json!(item["dateCreated"].as_str().unwrap_or(""));
    mapped["updated"] = json!(item["dateModified"].as_str().unwrap_or(""));
    mapped["license"] = json!("CurseForge");
    for (out, field) in [("sourceUrl", "sourceUrl"), ("issuesUrl", "issuesUrl"), ("wikiUrl", "wikiUrl")] {
        if let Some(v) = item["links"][field].as_str().filter(|v| !v.is_empty()) {
            mapped[out] = json!(v);
        }
    }
    cache::put(&key, &mapped);
    Ok(mapped)
}

fn map_file(file: &Value, kind: &str, item: &Value) -> Value {
    let mut versions: Vec<String> = Vec::new();
    let mut loaders: Vec<String> = Vec::new();
    let sortable = list(&file["sortableGameVersions"]);
    let plain = list(&file["gameVersions"]);
    let names = sortable
        .iter()
        .filter_map(|v| v["gameVersionName"].as_str().or(v["gameVersion"].as_str()))
        .map(str::to_string)
        .chain(plain.iter().filter_map(|v| v.as_str().map(str::to_string)));
    for name in names {
        let lower = name.to_lowercase();
        if ["forge", "fabric", "quilt", "neoforge"].contains(&lower.as_str()) {
            if !loaders.contains(&lower) {
                loaders.push(lower);
            }
        } else if name.starts_with(|c: char| c.is_ascii_digit()) && !versions.contains(&name) {
            versions.push(name);
        }
    }
    let hash = |algo: i64| list(&file["hashes"]).into_iter().find(|h| h["algo"] == algo).map(|h| h["value"].clone()).unwrap_or(Value::Null);
    let dependencies: Vec<Value> = list(&file["dependencies"])
        .iter()
        .filter(|d| d["modId"].is_number())
        .map(|d| {
            let kind = match d["relationType"].as_i64() {
                Some(3) => "required",
                Some(2) => "optional",
                Some(5) => "incompatible",
                Some(1 | 6) => "embedded",
                _ => "unknown",
            };
            json!({ "provider": "curseforge", "projectId": d["modId"].to_string(), "type": kind })
        })
        .collect();
    let name = file["displayName"].as_str().filter(|s| !s.is_empty()).or(file["fileName"].as_str()).unwrap_or("");
    let website = match item["links"]["websiteUrl"].as_str() {
        Some(base) => format!("{base}/files/{}", file["id"]),
        None => format!("https://www.curseforge.com/minecraft/mc-mods/{}/files/{}", item["slug"].as_str().unwrap_or(""), file["id"]),
    };
    let channel = match file["releaseType"].as_i64() {
        Some(2) => "beta",
        Some(3) => "alpha",
        _ => "release",
    };
    json!({
        "provider": "curseforge", "id": file["id"].to_string(), "projectId": file["modId"].to_string(),
        "name": name, "versionNumber": name, "gameVersions": versions, "loaders": loaders,
        "datePublished": file["fileDate"].as_str().map(str::to_string).unwrap_or_else(util::now_iso),
        "channel": channel, "fileName": file["fileName"], "fileSize": file["fileLength"].as_u64().unwrap_or(0),
        "downloadUrl": file["downloadUrl"], "websiteUrl": website, "sha1": hash(1), "sha512": hash(2),
        "dependencies": dependencies, "kind": kind, "isPrimary": true
    })
}

async fn files(mod_id: &Value, game_version: Option<&str>, loader: Option<&str>, size: i64) -> Result<Vec<Value>> {
    let mut path = format!("/mods/{mod_id}/files?index=0&pageSize={size}");
    if let Some(version) = game_version.filter(|v| !v.is_empty() && v.chars().all(|c| c.is_ascii_alphanumeric() || ".-".contains(c))) {
        path.push_str(&format!("&gameVersion={version}"));
    }
    if let Some(id) = loader.and_then(loader_id) {
        path.push_str(&format!("&modLoaderType={id}"));
    }
    Ok(list(&fetch(&path, None).await?["data"]).into_iter().filter(|f| f["id"].is_number()).collect())
}

pub async fn versions(query: &Value) -> Result<Value> {
    let info = project(query["projectId"].as_str().unwrap_or("")).await?;
    let item = raw_mod(info["id"].as_str().unwrap_or("")).await?;
    let kind = info["kind"].as_str().unwrap_or("mod").to_string();
    let loader = (kind == "mod" || kind == "modpack").then(|| query["loader"].as_str()).flatten();
    let found = files(&item["id"], query["gameVersion"].as_str(), loader, 50).await?;
    Ok(json!(found.iter().map(|f| map_file(f, &kind, &item)).collect::<Vec<_>>()))
}

pub async fn version_for(item: &Value, file_id: &str) -> Result<Value> {
    let Ok(file_id) = file_id.parse::<i64>() else { return err("VERSION_NOT_FOUND", tr!("Identificador de archivo de CurseForge no válido.", "Invalid CurseForge file id.")) };
    let response = fetch(&format!("/mods/{}/files/{file_id}", item["id"]), None).await?;
    if !response["data"]["id"].is_number() {
        return err("VERSION_NOT_FOUND", tr!("No se encontró este archivo de CurseForge.", "This CurseForge file could not be found."));
    }
    let classes = if item["gameId"].as_i64() == Some(BEDROCK_GAME) { categories(true).await } else { Vec::new() };
    Ok(map_file(&response["data"], kind_for_mod(item, &classes), item))
}

pub async fn latest_compatible(mod_id: &str, game_version: &str, loader: &str) -> Result<Option<Value>> {
    let item = raw_mod(mod_id).await?;
    let mut found = files(&item["id"], Some(game_version), Some(loader), 30).await?;
    found.retain(|f| f["isAvailable"] != false);
    found.sort_by(|a, b| b["fileDate"].as_str().cmp(&a["fileDate"].as_str()));
    Ok(found.first().map(|f| map_file(f, kind_for_mod(&item, &[]), &item)))
}

pub async fn download_url(mod_id: &str, file_id: &str, known: Option<&str>) -> Option<String> {
    if mod_id.parse::<i64>().is_ok() && file_id.parse::<i64>().is_ok() {
        match fetch(&format!("/mods/{mod_id}/files/{file_id}/download-url"), None).await {
            Ok(response) => {
                if let Some(url) = response["data"].as_str() {
                    return Some(url.to_string());
                }
            }
            Err(e) => logger::warn(&format!("CurseForge download URL lookup failed: {e}")),
        }
    }
    known.map(str::to_string)
}

async fn by_ids(path: &str, field: &str, ids: &[i64]) -> Result<Vec<Value>> {
    let mut out = Vec::new();
    for chunk in ids.chunks(100) {
        let mut body = json!({});
        body[field] = json!(chunk);
        out.extend(list(&fetch(path, Some(&body)).await?["data"]).into_iter().filter(|v| v["id"].is_number()));
    }
    Ok(out)
}

pub async fn files_by_ids(ids: &[i64]) -> Result<Vec<Value>> {
    by_ids("/mods/files", "fileIds", ids).await
}

pub async fn mods_by_ids(ids: &[i64]) -> Result<Vec<Value>> {
    by_ids("/mods", "modIds", ids).await
}
