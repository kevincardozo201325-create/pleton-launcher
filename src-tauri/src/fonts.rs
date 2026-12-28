//! Custom interface fonts imported by the player.
use crate::error::{err, AppError, Result};
use crate::{paths, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const MAX_FONT_BYTES: u64 = 10 * 1024 * 1024;
const FORMATS: [&str; 4] = ["ttf", "otf", "woff", "woff2"];
static LOCK: Mutex<()> = Mutex::new(());

fn dir() -> PathBuf {
    paths::config_dir().join("fonts")
}

fn file_of(font: &Value) -> PathBuf {
    let id = font["id"].as_str().unwrap_or_default().trim_start_matches("custom:");
    dir().join(format!("{id}.{}", font["format"].as_str().unwrap_or_default()))
}

pub fn list() -> Vec<Value> {
    let entries: Vec<Value> = util::read_json(&dir().join("index.json"));
    entries
        .into_iter()
        .filter(|f| {
            f["id"].as_str().and_then(|i| i.strip_prefix("custom:")).is_some_and(|i| uuid::Uuid::parse_str(i).is_ok())
                && f["name"].is_string()
                && f["format"].as_str().is_some_and(|x| FORMATS.contains(&x))
        })
        .collect()
}

fn matches_format(bytes: &[u8], format: &str) -> bool {
    if bytes.len() < 12 {
        return false;
    }
    match format {
        "ttf" => bytes.starts_with(&[0, 1, 0, 0]) || bytes.starts_with(b"true"),
        "otf" => bytes.starts_with(b"OTTO"),
        "woff" => bytes.starts_with(b"wOFF"),
        _ => bytes.starts_with(b"wOF2"),
    }
}

pub fn import(path: &Path) -> Result<Value> {
    let format = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !FORMATS.contains(&format.as_str()) {
        return err("FONT_INVALID", tr!("Formato de fuente no admitido.", "Unsupported font format."));
    }
    let info = std::fs::metadata(path)?;
    if !info.is_file() || info.len() > MAX_FONT_BYTES {
        return err("FONT_INVALID", tr!("Las fuentes deben pesar 10 MB o menos.", "Font files must be 10 MB or smaller."));
    }
    let bytes = std::fs::read(path)?;
    if !matches_format(&bytes, &format) {
        return err("FONT_INVALID", tr!("Archivo de fuente no válido.", "Invalid font file."));
    }
    let name: String = path.file_stem().map(|s| s.to_string_lossy().trim().chars().take(80).collect()).unwrap_or_default();
    let name = if name.is_empty() { "Custom font".to_string() } else { name };
    let font = json!({ "id": format!("custom:{}", util::uuid()), "name": name, "format": format });
    let _guard = LOCK.lock().unwrap();
    let mut entries = list();
    util::write_atomic(&file_of(&font), &bytes)?;
    entries.push(font.clone());
    util::write_json(&dir().join("index.json"), &entries)?;
    Ok(font)
}

fn find(id: &str) -> Result<Value> {
    list().into_iter().find(|f| f["id"] == id).ok_or_else(|| AppError::new("FONT_NOT_FOUND", tr!("No se encontró la fuente.", "Font not found.")))
}

pub fn read(id: &str) -> Result<String> {
    let font = find(id)?;
    let bytes = std::fs::read(file_of(&font))?;
    Ok(format!("data:font/{};base64,{}", font["format"].as_str().unwrap_or("ttf"), B64.encode(bytes)))
}

pub fn remove(id: &str) -> Result<()> {
    let _guard = LOCK.lock().unwrap();
    let Ok(font) = find(id) else { return Ok(()) };
    let rest: Vec<Value> = list().into_iter().filter(|f| f["id"] != id).collect();
    util::write_json(&dir().join("index.json"), &rest)?;
    let _ = std::fs::remove_file(file_of(&font));
    Ok(())
}
