//! Friend codes: an instance described as a short text that another player pastes.
//! A code only carries provider ids. Download addresses always come from the
//! provider's API, so a code cannot point the launcher at an arbitrary file.
use crate::downloads::{self, Operation, Request};
use crate::error::{err, AppError, Result};
use crate::{curseforge, http, icons, logger, mods, paths, profiles, settings, util};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use serde_json::{json, Value};
use std::io::{Read, Write};

const PREFIX: &str = "PLETON1-";
const API: &str = "https://api.modrinth.com/v2";
const MAX_FILES: usize = 600;
const MAX_DECODED: u64 = 128 * 1024;
/// Payload key, folder, allowed extension.
const GROUPS: [(&str, &str, &str); 3] = [("m", "mods", ".jar"), ("r", "resourcepacks", ".zip"), ("s", "shaderpacks", ".zip")];

pub fn encode(payload: &Value) -> Result<String> {
    let mut zip = ZlibEncoder::new(Vec::new(), Compression::best());
    zip.write_all(serde_json::to_string(payload)?.as_bytes())?;
    Ok(format!("{PREFIX}{}", B64.encode(zip.finish()?)))
}

fn invalid<T>() -> Result<T> {
    err("SHARE_CODE_INVALID", tr!("Ese código no es válido o está incompleto. Pide que te lo copien entero.", "That code is not valid or is incomplete. Ask for the whole message to be copied again."))
}

fn id(value: &Value) -> Option<&str> {
    value.as_str().filter(|v| (1..=16).contains(&v.len()) && v.chars().all(|c| c.is_ascii_alphanumeric()))
}

/// Accepts a bare code or a whole chat message that contains one.
pub fn decode(text: &str) -> Result<Value> {
    let Some(start) = text.find(PREFIX) else { return invalid() };
    let body: String = text[start + PREFIX.len()..]
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let Ok(packed) = B64.decode(body) else { return invalid() };
    let mut raw = Vec::new();
    if ZlibDecoder::new(packed.as_slice()).take(MAX_DECODED).read_to_end(&mut raw).is_err() {
        return invalid();
    }
    let Ok(payload) = serde_json::from_slice::<Value>(&raw) else { return invalid() };
    let version = payload["g"].as_str().unwrap_or("");
    let loader = payload["l"].as_str().unwrap_or("");
    if payload["v"] != 1
        || !profiles::valid_version_id(version)
        || !["vanilla", "fabric", "forge", "neoforge", "quilt"].contains(&loader)
        || payload["lv"].as_str().is_some_and(|v| !profiles::valid_version_id(v))
    {
        return invalid();
    }
    let mut total = payload["c"].as_array().map_or(0, Vec::len);
    for (key, ..) in GROUPS {
        let list = payload[key].as_array().map(Vec::as_slice).unwrap_or_default();
        if list.iter().any(|v| id(v).is_none()) {
            return invalid();
        }
        total += list.len();
    }
    let curse_ok = payload["c"].as_array().into_iter().flatten().all(|p| p[0].as_i64().is_some() && p[1].as_i64().is_some());
    if total > MAX_FILES || !curse_ok {
        return invalid();
    }
    Ok(payload)
}

pub async fn export(profile_id: &str) -> Result<Value> {
    let profile = profiles::get(profile_id)?;
    if profile["edition"] != "java" {
        return err("NOT_JAVA_PROFILE", tr!("Solo las instancias de Java Edition se pueden compartir con un código.", "Only Java Edition instances can be shared."));
    }
    let game = profiles::game_dir(profile_id)?;
    let saved = mods::sidecar(&game.join("mods"));
    let mut curse = Vec::new();
    // (group key, file name, sha1)
    let mut files = Vec::new();
    for (key, folder, extension) in GROUPS {
        let dir = game.join(folder);
        for (name, is_dir) in util::entries(&dir) {
            if is_dir || !name.to_lowercase().ends_with(extension) {
                continue;
            }
            let entry = &saved[&name];
            if key == "m" && entry["provider"] == "curseforge" {
                let number = |v: &Value| v.as_str().and_then(|s| s.parse::<i64>().ok()).or(v.as_i64());
                if let (Some(project), Some(file)) = (number(&entry["projectId"]), number(&entry["versionId"])) {
                    curse.push(json!([project, file]));
                    continue;
                }
            }
            let Ok(hash) = util::hash_file(&dir.join(&name), "sha1") else { continue };
            files.push((key, name, hash));
        }
    }
    // Recognising files by hash also covers mods that were copied in by hand.
    let found = if files.is_empty() {
        json!({})
    } else {
        let hashes: Vec<&str> = files.iter().map(|f| f.2.as_str()).collect();
        http::json(&format!("{API}/version_files"), &[], Some(&json!({ "hashes": hashes, "algorithm": "sha1" })), 30).await?
    };
    let java = &profile["java"];
    let mut payload = json!({
        "v": 1, "n": profile["name"], "g": java["versionId"], "l": java["loader"].as_str().unwrap_or("vanilla")
    });
    if let Some(v) = java["loaderVersion"].as_str() {
        payload["lv"] = json!(v);
    }
    let mut missing = Vec::new();
    let mut included = curse.len();
    for (key, name, hash) in &files {
        match id(&found[hash]["id"]) {
            Some(version) => {
                if !payload[*key].is_array() {
                    payload[*key] = json!([]);
                }
                payload[*key].as_array_mut().unwrap().push(json!(version));
                included += 1;
            }
            None => missing.push(name.clone()),
        }
    }
    if !curse.is_empty() {
        payload["c"] = json!(curse);
    }
    payload["o"] = json!(missing.iter().take(12).collect::<Vec<_>>());
    if included > MAX_FILES {
        return err("SHARE_TOO_LARGE", tr!("La instancia tiene demasiados archivos para un código.", "This instance has too many files to be shared."));
    }
    Ok(json!({ "code": encode(&payload)?, "name": profile["name"], "included": included, "missing": missing }))
}

struct Item {
    title: String,
    folder: &'static str,
    file_name: String,
    url: String,
    hashes: http::Hashes,
    size: u64,
    meta: Value,
}

async fn lookup(path: &str, ids: &[&str]) -> Result<Vec<Value>> {
    let mut out = Vec::new();
    for chunk in ids.chunks(100) {
        let url = reqwest::Url::parse_with_params(&format!("{API}/{path}"), &[("ids", serde_json::to_string(chunk)?)])
            .map_err(|e| AppError::new("UNKNOWN", e.to_string()))?;
        out.extend(http::get_json(url.as_str()).await?.as_array().cloned().unwrap_or_default());
    }
    Ok(out)
}

/// Turns the ids of a code into downloadable files. Returns the files and how many ids are gone.
async fn resolve(payload: &Value) -> Result<(Vec<Item>, usize)> {
    let mut wanted: Vec<(&'static str, &'static str, &str)> = Vec::new();
    for (key, folder, extension) in GROUPS {
        wanted.extend(payload[key].as_array().into_iter().flatten().filter_map(id).map(|v| (folder, extension, v)));
    }
    let mut items = Vec::new();
    let mut unavailable = 0;
    let ids: Vec<&str> = wanted.iter().map(|w| w.2).collect();
    let versions = lookup("versions", &ids).await?;
    let mut projects: Vec<&str> = versions.iter().filter_map(|v| id(&v["project_id"])).collect();
    projects.sort_unstable();
    projects.dedup();
    let projects = lookup("projects", &projects).await?;
    for (folder, extension, version_id) in wanted {
        let version = versions.iter().find(|v| v["id"] == version_id);
        let file = version.and_then(|v| {
            let files = v["files"].as_array()?;
            files.iter().find(|f| f["primary"] == true).or(files.first())
        });
        let (Some(version), Some(file)) = (version, file) else {
            unavailable += 1;
            continue;
        };
        let name = util::safe_file_name(file["filename"].as_str().unwrap_or(""), "download");
        let url = file["url"].as_str().unwrap_or("");
        if !name.to_lowercase().ends_with(extension) || !url.starts_with("https://") {
            unavailable += 1;
            continue;
        }
        let project = projects.iter().find(|p| p["id"] == version["project_id"]);
        let title = project.and_then(|p| p["title"].as_str()).unwrap_or(&name).to_string();
        items.push(Item {
            meta: json!({
                "provider": "modrinth", "projectId": version["project_id"], "versionId": version["id"],
                "versionNumber": version["version_number"], "title": title,
                "iconUrl": project.map(|p| p["icon_url"].clone())
            }),
            title,
            folder,
            url: url.to_string(),
            hashes: http::Hashes {
                sha1: file["hashes"]["sha1"].as_str().map(str::to_string),
                sha512: file["hashes"]["sha512"].as_str().map(str::to_string),
                sha256: None,
            },
            size: file["size"].as_u64().unwrap_or(0),
            file_name: name,
        });
    }

    let pairs: Vec<(i64, i64)> = payload["c"].as_array().into_iter().flatten().filter_map(|p| Some((p[0].as_i64()?, p[1].as_i64()?))).collect();
    if !pairs.is_empty() {
        if !curseforge::configured() {
            return err("CURSEFORGE_REQUIRED", tr!("Esta instancia usa mods de CurseForge. Añade tu clave de CurseForge en Ajustes y vuelve a pegar el código.", "This instance uses CurseForge mods. Add your CurseForge key in Settings and paste the message again."));
        }
        let files = curseforge::files_by_ids(&pairs.iter().map(|p| p.1).collect::<Vec<_>>()).await?;
        let found = curseforge::mods_by_ids(&pairs.iter().map(|p| p.0).collect::<Vec<_>>()).await?;
        for (project, file_id) in pairs {
            let Some(file) = files.iter().find(|f| f["id"] == file_id && f["modId"] == project) else {
                unavailable += 1;
                continue;
            };
            let name = util::safe_file_name(file["fileName"].as_str().unwrap_or(""), "download");
            let url = curseforge::download_url(&project.to_string(), &file_id.to_string(), file["downloadUrl"].as_str()).await;
            let (Some(url), true) = (url, name.to_lowercase().ends_with(".jar")) else {
                unavailable += 1;
                continue;
            };
            let item = found.iter().find(|m| m["id"] == project);
            let title = item.and_then(|m| m["name"].as_str()).unwrap_or(&name).to_string();
            let sha1 = file["hashes"].as_array().into_iter().flatten().find(|h| h["algo"] == 1).and_then(|h| h["value"].as_str());
            items.push(Item {
                meta: json!({
                    "provider": "curseforge", "projectId": project.to_string(), "versionId": file_id.to_string(),
                    "title": title, "iconUrl": item.map(|m| m["logo"]["thumbnailUrl"].clone())
                }),
                title,
                folder: "mods",
                file_name: name,
                url,
                hashes: http::Hashes::sha1(sha1),
                size: file["fileLength"].as_u64().unwrap_or(0),
            });
        }
    }
    Ok((items, unavailable))
}

/// What a code would install, shown before anything is downloaded.
pub async fn preview(code: &str) -> Result<Value> {
    let payload = decode(code)?;
    let (items, unavailable) = resolve(&payload).await?;
    let files: Vec<Value> = items
        .iter()
        .map(|i| json!({ "title": i.title, "kind": match i.folder { "mods" => "mod", "resourcepacks" => "resourcepack", _ => "shader" } }))
        .collect();
    let omitted: Vec<&str> = payload["o"].as_array().into_iter().flatten().filter_map(Value::as_str).take(12).collect();
    Ok(json!({
        "name": payload["n"].as_str().unwrap_or("Instancia"), "minecraft": payload["g"], "loader": payload["l"],
        "files": files, "unavailable": unavailable, "omitted": omitted
    }))
}

fn free_name(desired: &str) -> String {
    let base: String = desired.trim().chars().take(40).collect();
    let base = if base.is_empty() { "Instancia".to_string() } else { base };
    let taken: Vec<String> = profiles::list().iter().filter_map(|p| p["name"].as_str().map(str::to_lowercase)).collect();
    let mut name = base.clone();
    let mut index = 2;
    while taken.contains(&name.to_lowercase()) {
        name = format!("{base} {index}");
        index += 1;
    }
    name
}

async fn fill(profile_id: &str, name: &str, items: &[Item], operation: &Operation) -> Result<()> {
    let game = paths::profile_game_dir(&settings::data_root(), profile_id);
    let progress = operation.handle();
    let done = std::sync::atomic::AtomicUsize::new(0);
    let total = items.len();
    let results = futures_util::future::join_all(items.iter().map(|item| {
        let destination = game.join(item.folder).join(&item.file_name);
        let (done, progress) = (&done, &progress);
        async move {
            let queued = downloads::enqueue(Request {
                title: item.title.clone(),
                subtitle: String::new(),
                provider: String::new(),
                kind: "modpack".into(),
                url: item.url.clone(),
                destination,
                size: item.size,
                hashes: item.hashes.clone(),
                icon_url: item.meta["iconUrl"].as_str().map(str::to_string),
                batch: (format!("share-{profile_id}"), name.to_string()),
            });
            let result = match queued {
                Ok(id) => downloads::wait_for(&id).await.map(|_| ()),
                Err(e) => Err(e),
            };
            let count = done.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            progress.stage(&format!("downloading {count}/{total}"), Some(count as f64 / total as f64 * 100.0));
            result
        }
    }))
    .await;
    if let Some(e) = results.into_iter().find_map(|r| r.err()) {
        return Err(e);
    }
    let dir = game.join("mods");
    let mut index = mods::sidecar(&dir);
    for item in items.iter().filter(|i| i.folder == "mods") {
        index[item.file_name.as_str()] = item.meta.clone();
    }
    if items.iter().any(|i| i.folder == "mods") {
        mods::write_sidecar(&dir, &index)?;
    }
    Ok(())
}

pub async fn install(code: &str) -> Result<Value> {
    let payload = decode(code)?;
    let (items, unavailable) = resolve(&payload).await?;
    let name = free_name(payload["n"].as_str().unwrap_or(""));
    let profile = profiles::create(&json!({
        "name": name, "edition": "java",
        "java": { "versionId": payload["g"], "loader": payload["l"], "loaderVersion": payload["lv"], "jvmArgs": settings::str_at("/java/defaultJvmArgs") }
    }))?;
    let id = profile["id"].as_str().unwrap_or_default().to_string();
    let operation = Operation::new(&tr!("Instalando {name}", "Installing {name}"), "", "modpack");
    let result = fill(&id, &name, &items, &operation).await;
    if result.is_err() {
        let _ = profiles::remove(&id);
    } else {
        icons::queue(settings::data_root(), id.clone());
        logger::info(&format!("Shared instance installed: {name} ({} files)", items.len()));
    }
    operation.close(result, "completed")?;
    Ok(json!({ "profileId": id, "profileName": name, "fileCount": items.len(), "skipped": unavailable, "warnings": [] }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Value {
        json!({ "v": 1, "n": "Con amigos", "g": "1.21.8", "l": "fabric", "lv": "0.17.2", "m": ["AbCd1234", "EfGh5678"] })
    }

    #[test]
    fn code_survives_a_chat_message() {
        let code = encode(&sample()).unwrap();
        let message = format!("Jugá conmigo:\n```{code}```\nbajá PLETON primero");
        assert_eq!(decode(&message).unwrap(), sample());
    }

    #[test]
    fn a_normal_modpack_fits_in_a_discord_message() {
        let ids: Vec<String> = (0..120u64).map(|i| format!("{:08X}", i.wrapping_mul(2_654_435_761))).collect();
        let mut payload = sample();
        payload["m"] = json!(ids);
        assert!(encode(&payload).unwrap().len() < 1800);
    }

    #[test]
    fn rejects_hostile_or_broken_codes() {
        for (key, value) in [("g", json!("../../x")), ("l", json!("evil")), ("m", json!(["../x"])), ("m", json!(["https://a"])), ("v", json!(2))] {
            let mut payload = sample();
            payload[key] = value;
            assert!(decode(&encode(&payload).unwrap()).is_err(), "{key}");
        }
        assert!(decode("hola").is_err());
        assert!(decode("PLETON1-zzzz").is_err());
        let mut huge = sample();
        huge["n"] = json!("a".repeat(1_000_000));
        assert!(decode(&encode(&huge).unwrap()).is_err());
    }
}
