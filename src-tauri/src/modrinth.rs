//! Modrinth v2 provider (Java Edition only).
use crate::error::{err, Result};
use crate::{cache, http, util};
use serde_json::{json, Value};

const API: &str = "https://api.modrinth.com/v2";
const LOADERS: [&str; 4] = ["fabric", "forge", "neoforge", "quilt"];

fn url(base: &str, params: &[(&str, String)]) -> String {
    match reqwest::Url::parse_with_params(base, params) {
        Ok(u) if !params.is_empty() => u.to_string(),
        _ => base.to_string(),
    }
}

fn strings(value: &Value) -> Vec<String> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string).collect()
}

fn segment(value: &str) -> String {
    value.chars().filter(|c| c.is_ascii_alphanumeric() || "-_.!+".contains(*c)).collect()
}

fn kind_for(project_type: &str) -> &str {
    match project_type {
        "modpack" | "datapack" | "resourcepack" | "shader" => project_type,
        "world" => "map",
        _ => "mod",
    }
}

fn or_now(value: &Value) -> Value {
    if value.is_string() { value.clone() } else { json!(util::now_iso()) }
}

pub async fn search(query: &Value) -> Result<Value> {
    if query["edition"] != "java" {
        return err("PROVIDER_EDITION_MISMATCH", tr!("Modrinth no tiene contenido de Minecraft: Bedrock Edition.", "Modrinth does not host Minecraft: Bedrock Edition content."));
    }
    let key = format!("mr:search:{query}");
    if let Some(hit) = cache::get(&key, 60) {
        return Ok(hit);
    }
    let limit = query["limit"].as_i64().unwrap_or(20).clamp(1, 50);
    let offset = query["offset"].as_i64().unwrap_or(0).max(0);
    let kind = query["kind"].as_str().unwrap_or("all");
    let types: Vec<&str> = if kind == "all" { vec!["mod", "modpack", "resourcepack", "shader", "datapack"] } else { vec![kind] };
    let mut facets = vec![types
        .iter()
        .map(|t| format!("project_type:{}", if *t == "map" { "world" } else { t }))
        .collect::<Vec<_>>()];
    if let Some(version) = query["gameVersion"].as_str().filter(|v| !v.is_empty()) {
        facets.push(vec![format!("versions:{version}")]);
    }
    if let Some(loader) = query["loader"].as_str().filter(|l| !l.is_empty() && *l != "vanilla") {
        if kind == "mod" || kind == "modpack" {
            facets.push(vec![format!("categories:{loader}")]);
        }
    }
    let index = match query["sort"].as_str() {
        Some(sort @ ("downloads" | "newest" | "updated")) => sort,
        _ => "relevance",
    };
    let response = http::get_json(&url(
        &format!("{API}/search"),
        &[
            ("query", query["query"].as_str().unwrap_or("").to_string()),
            ("limit", limit.to_string()),
            ("offset", offset.to_string()),
            ("index", index.to_string()),
            ("facets", serde_json::to_string(&facets)?),
        ],
    ))
    .await?;
    let hits: Vec<Value> = response["hits"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|hit| {
            let categories = if hit["display_categories"].is_array() { strings(&hit["display_categories"]) } else { strings(&hit["categories"]) };
            let project_type = hit["project_type"].as_str().unwrap_or("mod").to_string();
            let all_types = strings(&hit["all_project_types"]);
            let resolved = if kind != "all" && (project_type == kind || all_types.iter().any(|t| t == kind) || categories.iter().any(|c| c == kind)) {
                kind.to_string()
            } else if project_type == "mod" && all_types.iter().any(|t| t == "datapack") {
                "datapack".to_string()
            } else {
                kind_for(&project_type).to_string()
            };
            let versions = strings(&hit["versions"]);
            let loaders: Vec<&String> = categories.iter().filter(|c| LOADERS.contains(&c.as_str())).collect();
            json!({
                "provider": "modrinth", "id": hit["project_id"], "slug": hit["slug"], "title": hit["title"],
                "author": hit["author"].as_str().unwrap_or("Modrinth"),
                "description": hit["description"].as_str().unwrap_or(""),
                "iconUrl": hit["icon_url"], "downloads": hit["downloads"].as_i64().unwrap_or(0),
                "follows": hit["follows"].as_i64().unwrap_or(0), "categories": categories,
                "gameVersions": versions[versions.len().saturating_sub(80)..], "loaders": loaders,
                "kind": resolved, "projectType": project_type, "dateModified": or_now(&hit["date_modified"]),
                "url": format!("https://modrinth.com/{project_type}/{}", hit["slug"].as_str().unwrap_or(""))
            })
        })
        .collect();
    let result = json!({
        "hits": hits, "total": response["total_hits"].as_i64().unwrap_or(0),
        "offset": response["offset"].as_i64().unwrap_or(offset), "limit": response["limit"].as_i64().unwrap_or(limit),
        "provider": "modrinth", "edition": "java"
    });
    cache::put(&key, &result);
    Ok(result)
}

async fn team_author(team: &str) -> Option<String> {
    let members = http::get_json(&format!("{API}/team/{}/members", segment(team))).await.ok()?;
    let named: Vec<&Value> = members.as_array()?.iter().filter(|m| m["user"]["username"].is_string()).collect();
    let lead = named
        .iter()
        .find(|m| m["role"].as_str().is_some_and(|r| r.eq_ignore_ascii_case("project lead")))
        .or_else(|| named.iter().find(|m| m["accepted"] != false))
        .or_else(|| named.first())?;
    lead["user"]["username"].as_str().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub async fn project(id: &str) -> Result<Value> {
    let key = format!("mr:project:{id}");
    if let Some(hit) = cache::get(&key, 300) {
        return Ok(hit);
    }
    let raw = http::get_json(&format!("{API}/project/{}", segment(id))).await?;
    if !raw["id"].is_string() {
        return err("PROJECT_NOT_FOUND", tr!("No se encontró este proyecto de Modrinth.", "This Modrinth project could not be found."));
    }
    let author = match raw["team"].as_str() {
        Some(team) => team_author(team).await,
        None => None,
    };
    let project_type = raw["project_type"].as_str().unwrap_or("mod").to_string();
    let loaders = strings(&raw["loaders"]);
    let kind = if project_type == "mod" && loaders.iter().any(|l| l == "datapack") { "datapack" } else { kind_for(&project_type) };
    let license = raw["license"]["name"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| raw["license"]["id"].as_str().map(str::trim).filter(|s| !s.is_empty()))
        .map(|s| s.trim_start_matches("LicenseRef-").replace('-', " "))
        .unwrap_or_else(|| "Unknown".to_string());
    let gallery: Vec<Value> = raw["gallery"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|g| json!({ "url": if g["raw_url"].is_string() { &g["raw_url"] } else { &g["url"] }, "title": g["title"], "featured": g["featured"] }))
        .collect();
    let slug = raw["slug"].as_str().unwrap_or("").to_string();
    let mapped = json!({
        "provider": "modrinth", "id": raw["id"], "slug": slug, "title": raw["title"],
        "author": author.unwrap_or_else(|| "Modrinth".to_string()),
        "description": raw["description"].as_str().unwrap_or(""), "iconUrl": raw["icon_url"],
        "downloads": raw["downloads"].as_i64().unwrap_or(0), "follows": raw["followers"].as_i64().unwrap_or(0),
        "categories": strings(&raw["categories"]), "gameVersions": strings(&raw["game_versions"]), "loaders": loaders,
        "kind": kind, "projectType": project_type, "dateModified": or_now(&raw["updated"]),
        "url": format!("https://modrinth.com/{project_type}/{slug}"),
        "body": raw["body"].as_str().unwrap_or(""), "bodyFormat": "markdown", "gallery": gallery,
        "published": raw["published"].as_str().unwrap_or(""), "updated": raw["updated"].as_str().unwrap_or(""),
        "license": license, "sourceUrl": raw["source_url"], "issuesUrl": raw["issues_url"],
        "wikiUrl": raw["wiki_url"], "discordUrl": raw["discord_url"],
        "clientSide": raw["client_side"], "serverSide": raw["server_side"]
    });
    cache::put(&key, &mapped);
    cache::put(&format!("mr:project:{}", mapped["id"].as_str().unwrap_or("")), &mapped);
    Ok(mapped)
}

fn map_version(version: &Value, project: &Value) -> Value {
    let files = version["files"].as_array();
    let file = files
        .and_then(|f| f.iter().find(|f| f["primary"] == true).or_else(|| f.first()))
        .cloned()
        .unwrap_or(Value::Null);
    let number = version["version_number"].as_str().unwrap_or("");
    let dependencies: Vec<Value> = version["dependencies"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|d| {
            let kind = match d["dependency_type"].as_str() {
                Some(t @ ("required" | "optional" | "incompatible" | "embedded")) => t,
                _ => "unknown",
            };
            let mut out = json!({ "provider": "modrinth", "type": kind });
            if d["project_id"].is_string() {
                out["projectId"] = d["project_id"].clone();
            }
            if d["version_id"].is_string() {
                out["versionId"] = d["version_id"].clone();
            }
            out
        })
        .collect();
    json!({
        "provider": "modrinth", "id": version["id"], "projectId": version["project_id"], "name": version["name"],
        "versionNumber": number, "gameVersions": strings(&version["game_versions"]), "loaders": strings(&version["loaders"]),
        "datePublished": or_now(&version["date_published"]), "channel": version["version_type"].as_str().unwrap_or("release"),
        "fileName": file["filename"].as_str().map(str::to_string).unwrap_or_else(|| format!("{number}.jar")),
        "fileSize": file["size"].as_u64().unwrap_or(0), "downloadUrl": file["url"],
        "websiteUrl": format!("{}/version/{}", project["url"].as_str().unwrap_or(""), version["id"].as_str().unwrap_or("")),
        "sha1": file["hashes"]["sha1"], "sha512": file["hashes"]["sha512"],
        "dependencies": dependencies, "kind": project["kind"], "isPrimary": file["primary"]
    })
}

pub async fn versions(query: &Value) -> Result<Value> {
    let info = project(query["projectId"].as_str().unwrap_or("")).await?;
    let id = info["id"].as_str().unwrap_or("").to_string();
    let key = format!("mr:versions:{id}:{}:{}:{}", query["gameVersion"], query["loader"], query["kind"]);
    if let Some(hit) = cache::get(&key, 300) {
        return Ok(hit);
    }
    let mut params = Vec::new();
    if let Some(version) = query["gameVersion"].as_str().filter(|v| !v.is_empty()) {
        params.push(("game_versions", json!([version]).to_string()));
    }
    if let Some(loader) = query["loader"].as_str().filter(|l| !l.is_empty() && *l != "vanilla") {
        if info["kind"] == "mod" || info["kind"] == "modpack" {
            params.push(("loaders", json!([loader]).to_string()));
        }
    }
    let response = http::get_json(&url(&format!("{API}/project/{}/version", segment(&id)), &params)).await?;
    let wanted = query["kind"].as_str().unwrap_or("");
    let mapped: Vec<Value> = response
        .as_array()
        .into_iter()
        .flatten()
        .filter(|v| v["id"].is_string())
        .map(|v| map_version(v, &info))
        .filter(|v| crate::content::kind_matches_file(wanted, v["fileName"].as_str().unwrap_or("")))
        .collect();
    let mapped = json!(mapped);
    cache::put(&key, &mapped);
    Ok(mapped)
}

pub async fn version_by_id(version_id: &str, project_id: Option<&str>) -> Result<Value> {
    let raw = http::get_json(&format!("{API}/version/{}", segment(version_id))).await?;
    if !raw["id"].is_string() {
        return err("VERSION_NOT_FOUND", tr!("No se encontró esta versión de Modrinth.", "This Modrinth version could not be found."));
    }
    let info = project(project_id.unwrap_or_else(|| raw["project_id"].as_str().unwrap_or(""))).await?;
    Ok(map_version(&raw, &info))
}
