//! Mojang version metadata and the local version folders.
use crate::error::{err, AppError, Result};
use crate::{http, paths, profiles, settings, util};
use serde_json::{json, Value};
use std::path::PathBuf;

const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

pub fn versions_dir() -> PathBuf {
    paths::java_root(&settings::data_root()).join("versions")
}

pub fn json_path(id: &str) -> PathBuf {
    versions_dir().join(id).join(format!("{id}.json"))
}

pub fn jar_path(id: &str) -> PathBuf {
    versions_dir().join(id).join(format!("{id}.jar"))
}

pub fn check_id(id: &str) -> Result<()> {
    if profiles::valid_version_id(id) || (id.len() <= 80 && !id.contains(['/', '\\', ':']) && !id.starts_with('.') && !id.is_empty()) {
        Ok(())
    } else {
        err("INVALID_VERSION", tr!("Versión de Minecraft no válida.", "Invalid Minecraft version id."))
    }
}

pub async fn manifest(force: bool) -> Result<Value> {
    let cache = paths::cache_root(&settings::data_root()).join("meta").join("version_manifest_v2.json");
    let disk: Option<Value> = util::read_json_opt(&cache).filter(|d: &Value| d["versions"].as_array().is_some_and(|v| !v.is_empty()));
    if let Some(d) = &disk {
        if !force && util::now_ms() - d["fetchedAt"].as_i64().unwrap_or(0) < 6 * 3600 * 1000 {
            return Ok(d.clone());
        }
    }
    let fetched = http::json(MANIFEST_URL, &[], None, 30).await.and_then(|raw| {
        let Some(versions) = raw["versions"].as_array().filter(|v| !v.is_empty()) else {
            return err("MANIFEST_INVALID", tr!("Mojang devolvió una lista de versiones no válida.", "Mojang returned an invalid version manifest."));
        };
        let versions: Vec<Value> = versions
            .iter()
            .map(|v| json!({ "id": v["id"], "type": v["type"], "releaseTime": v["releaseTime"], "url": v["url"], "sha1": v["sha1"] }))
            .collect();
        Ok(json!({ "latest": raw["latest"], "versions": versions, "fetchedAt": util::now_ms() }))
    });
    match fetched {
        Ok(value) => {
            util::write_json(&cache, &value)?;
            Ok(value)
        }
        Err(e) => disk.ok_or_else(|| AppError::new("MANIFEST_UNAVAILABLE", tr!("No se pudo cargar la lista de versiones de Minecraft: {e}", "Could not load the Minecraft version list: {e}"))),
    }
}

pub async fn find(id: &str) -> Result<Value> {
    let list = manifest(false).await?;
    list["versions"]
        .as_array()
        .and_then(|a| a.iter().find(|v| v["id"] == id))
        .cloned()
        .ok_or_else(|| AppError::new("VERSION_NOT_FOUND", tr!("Mojang no ofrece la versión {id} de Minecraft.", "Minecraft version {id} is not available from Mojang.")))
}

pub fn local(id: &str) -> Option<Value> {
    check_id(id).ok()?;
    util::read_json_opt(&json_path(id))
}

/// The installed JSON, or a cached copy from Mojang.
pub async fn version_json(id: &str) -> Result<Value> {
    check_id(id)?;
    if let Some(v) = local(id).filter(|v| v["id"].is_string()) {
        return Ok(v);
    }
    let cached = paths::cache_root(&settings::data_root()).join("meta").join("versions").join(format!("{id}.json"));
    if let Some(v) = util::read_json_opt::<Value>(&cached).filter(|v| v["id"].is_string()) {
        return Ok(v);
    }
    let meta = find(id).await?;
    let value = http::get_json(meta["url"].as_str().unwrap_or_default()).await?;
    if !value["id"].is_string() {
        return err("VERSION_INVALID", tr!("Mojang devolvió datos no válidos para Minecraft {id}.", "Mojang returned invalid metadata for Minecraft {id}."));
    }
    util::write_json(&cached, &value)?;
    Ok(value)
}

/// Installed inheritance chain, child first.
pub fn chain(id: &str) -> Result<Vec<Value>> {
    let Some(mut current) = local(id) else {
        return err("VERSION_NOT_INSTALLED", tr!("Minecraft {id} todavía no está instalado.", "Minecraft {id} is not installed yet."));
    };
    let mut chain = Vec::new();
    loop {
        let parent = current["inheritsFrom"].as_str().map(str::to_string);
        chain.push(current);
        match parent {
            Some(p) if chain.len() < 12 => {
                current = local(&p).ok_or_else(|| AppError::new("VERSION_NOT_INSTALLED", tr!("Minecraft {p} todavía no está instalado.", "Minecraft {p} is not installed yet.")))?;
            }
            _ => return Ok(chain),
        }
    }
}

pub fn installed_ids() -> Vec<String> {
    let mut ids: Vec<String> = util::entries(&versions_dir())
        .into_iter()
        .filter(|(n, dir)| *dir && !n.starts_with('.') && json_path(n).exists())
        .map(|(n, _)| n)
        .collect();
    ids.sort();
    ids
}

/// Newest first, releases before pre-releases.
pub fn compare_desc(a: &str, b: &str) -> std::cmp::Ordering {
    let tokens = |v: &str| v.split(|c: char| !c.is_ascii_digit()).filter_map(|p| p.parse::<u64>().ok()).collect::<Vec<_>>();
    let (x, y) = (tokens(a), tokens(b));
    for i in 0..x.len().max(y.len()) {
        let ordering = y.get(i).unwrap_or(&0).cmp(x.get(i).unwrap_or(&0));
        if ordering.is_ne() {
            return ordering;
        }
    }
    let stable = |v: &str| {
        let l = v.to_lowercase();
        !["alpha", "beta", "pre", "rc", "snapshot"].iter().any(|w| l.contains(w))
    };
    stable(b).cmp(&stable(a)).then_with(|| b.cmp(a))
}
