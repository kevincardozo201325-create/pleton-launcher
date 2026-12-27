//! Pictures and names for installed packs and instances.
use crate::{archive, http, paths, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

const MAX_IMAGE: u64 = 2 * 1024 * 1024;
const MODRINTH: &str = "https://api.modrinth.com/v2";

pub fn image_data_url(bytes: &[u8]) -> Option<String> {
    let mime = if bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        "image/png"
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "image/gif"
    } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", B64.encode(bytes)))
}

fn plain_text(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(plain_text).collect(),
        Value::Object(o) => o.get("text").map(plain_text).unwrap_or_default() + &o.get("extra").map(plain_text).unwrap_or_default(),
        _ => String::new(),
    }
}

/// (icon, description) from pack.png and pack.mcmeta inside an installed zip.
pub fn pack_info(path: &Path) -> (Option<String>, Option<String>) {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
        return (None, None);
    }
    let Ok(mut zip) = archive::open(path) else { return (None, None) };
    let names = archive::names(&zip);
    let lower = |n: &str| n.replace('\\', "/").to_lowercase();
    let description = names
        .iter()
        .find(|n| lower(n) == "pack.mcmeta" || lower(n).ends_with("/pack.mcmeta"))
        .and_then(|n| archive::read_text(&mut zip, n))
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .map(|v| plain_text(&v["pack"]["description"]))
        .map(|text| {
            let mut skip = false;
            let clean: String = text.chars().filter(|&c| {
                let formatting = skip || c == '§';
                skip = c == '§';
                !formatting
            }).collect();
            clean.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(240).collect::<String>()
        })
        .filter(|s| !s.is_empty());
    let mut icons: Vec<&String> = names
        .iter()
        .filter(|n| {
            let l = lower(n);
            let base = l.rsplit('/').next().unwrap_or("");
            let (stem, ext) = base.rsplit_once('.').unwrap_or((base, ""));
            ["pack", "icon", "logo"].contains(&stem) && ["png", "jpg", "jpeg", "webp", "gif"].contains(&ext)
        })
        .collect();
    icons.sort_by_key(|n| {
        let l = lower(n);
        if l == "pack.png" { 0 } else if l.starts_with("shaders/") { 1 } else { l.split('/').count() }
    });
    let icon = icons.iter().take(4).find_map(|n| archive::read(&mut zip, n, MAX_IMAGE).and_then(|b| image_data_url(&b)));
    (icon, description)
}

/// Looks up a zip on Modrinth by its SHA1.
pub async fn modrinth_file_metadata(path: &Path) -> Option<Value> {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) || !path.is_file() {
        return None;
    }
    let sha1 = util::hash_file(path, "sha1").ok()?;
    let version = http::json(&format!("{MODRINTH}/version_file/{sha1}?algorithm=sha1"), &[], None, 5).await.ok()?;
    let id = version["project_id"].as_str()?;
    let project = http::json(&format!("{MODRINTH}/project/{id}"), &[], None, 5).await.ok()?;
    project["title"].as_str()?;
    Some(json!({
        "title": project["title"], "description": project["description"],
        "iconUrl": project["icon_url"], "versionNumber": version["version_number"]
    }))
}

static QUEUED: LazyLock<Mutex<HashSet<PathBuf>>> = LazyLock::new(Default::default);
static CHECKED: LazyLock<Mutex<HashMap<PathBuf, (String, std::time::Instant)>>> = LazyLock::new(Default::default);

pub fn automatic(root: &Path, id: &str) -> Option<String> {
    let cache: Value = util::read_json(&paths::profile_dir(root, id).join("automatic-icon.json"));
    cache["image"].as_str().map(str::to_string)
}

/// Uses the most downloaded installed mod as the instance picture, in the background.
pub fn queue(root: PathBuf, id: String) {
    let key = paths::profile_dir(&root, &id);
    if !QUEUED.lock().unwrap().insert(key.clone()) {
        return;
    }
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
        let changed = refresh(&root, &id).await;
        QUEUED.lock().unwrap().remove(&key);
        if changed {
            crate::profiles::broadcast();
        }
    });
}

async fn refresh(root: &Path, id: &str) -> bool {
    let mods = paths::profile_game_dir(root, id).join("mods");
    let mut names: Vec<String> = util::entries(&mods)
        .into_iter()
        .filter(|(n, dir)| !dir && (n.to_lowercase().ends_with(".jar") || n.to_lowercase().ends_with(".jar.disabled")))
        .map(|(n, _)| n)
        .collect();
    names.sort();
    let sidecar: Value = util::read_json(&mods.join(".pleton-index.json"));
    let fingerprint = names
        .iter()
        .map(|n| format!("{n}:{}:{}", util::modified_ms(&mods.join(n)), sidecar[n]["projectId"]))
        .collect::<Vec<_>>()
        .join("|");
    let key = paths::profile_dir(root, id);
    if CHECKED.lock().unwrap().get(&key).is_some_and(|(f, at)| *f == fingerprint && at.elapsed().as_secs() < 6 * 3600) {
        return false;
    }
    let mut ids: HashSet<String> = HashSet::new();
    let mut saved: Vec<(i64, String)> = Vec::new();
    let mut unknown = Vec::new();
    for name in &names {
        let meta = &sidecar[name];
        match (meta["provider"].as_str(), meta["projectId"].as_str()) {
            (Some("modrinth"), Some(p)) => {
                ids.insert(p.to_string());
            }
            (Some("curseforge"), Some(_)) => {
                if let (Some(url), Some(n)) = (meta["iconUrl"].as_str(), meta["downloads"].as_i64()) {
                    saved.push((n, url.to_string()));
                }
            }
            _ => {
                if let Ok(hash) = util::hash_file(&mods.join(name), "sha1") {
                    unknown.push(hash);
                }
            }
        }
    }
    for batch in unknown.chunks(100) {
        let body = json!({ "hashes": batch, "algorithm": "sha1" });
        let Ok(found) = http::json(&format!("{MODRINTH}/version_files"), &[], Some(&body), 15).await else { return false };
        ids.extend(found.as_object().into_iter().flatten().filter_map(|(_, v)| v["project_id"].as_str().map(str::to_string)));
    }
    let ids: Vec<String> = ids.into_iter().collect();
    for batch in ids.chunks(100) {
        let Ok(url) = reqwest::Url::parse_with_params(&format!("{MODRINTH}/projects"), [("ids", json!(batch).to_string())]) else { return false };
        let Ok(projects) = http::get_json(url.as_str()).await else { return false };
        for project in projects.as_array().into_iter().flatten() {
            if project["project_type"] == "mod" {
                if let Some(icon) = project["icon_url"].as_str() {
                    saved.push((project["downloads"].as_i64().unwrap_or(0), icon.to_string()));
                }
            }
        }
    }
    saved.sort_by(|a, b| b.cmp(a));
    let previous = automatic(root, id);
    let image = match saved.first() {
        Some((_, url)) => match http::get_bytes(url, MAX_IMAGE as usize).await.ok().and_then(|b| image_data_url(&b)) {
            Some(image) => Some(image),
            None => return false,
        },
        None => None,
    };
    if !paths::profile_file(root, id).exists() {
        return false;
    }
    let _ = util::write_json(&key.join("automatic-icon.json"), &json!({ "image": image }));
    CHECKED.lock().unwrap().insert(key, (fingerprint, std::time::Instant::now()));
    previous != image
}
