//! File, hashing and name helpers shared by every service.
use crate::error::{AppError, Result};
use serde::de::DeserializeOwned;
use serde::Serialize;
use sha1::Digest;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

pub fn uuid() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn read_json_opt<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let text = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

pub fn read_json<T: DeserializeOwned + Default>(path: &Path) -> T {
    read_json_opt(path).unwrap_or_default()
}

static WRITE_COUNTER: AtomicU64 = AtomicU64::new(0);

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let n = WRITE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp = PathBuf::from(format!("{}.{}.{}.{n}.tmp", path.display(), std::process::id(), now_ms()));
    std::fs::write(&tmp, data)?;
    if std::fs::rename(&tmp, path).is_err() {
        let _ = std::fs::remove_file(path);
        std::fs::rename(&tmp, path)?;
    }
    Ok(())
}

pub fn write_json<T: Serialize + ?Sized>(path: &Path, value: &T) -> Result<()> {
    write_atomic(path, serde_json::to_string_pretty(value)?.as_bytes())
}

fn hash_reader<D: Digest>(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = D::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex(&hasher.finalize()))
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// `algorithm` is "sha1", "sha256" or "sha512".
pub fn hash_file(path: &Path, algorithm: &str) -> Result<String> {
    match algorithm {
        "sha1" => hash_reader::<sha1::Sha1>(path),
        "sha256" => hash_reader::<sha2::Sha256>(path),
        "sha512" => hash_reader::<sha2::Sha512>(path),
        _ => Err(AppError::new("UNKNOWN", tr!("Tipo de hash no admitido", "Unsupported hash"))),
    }
}

pub fn safe_file_name(input: &str, fallback: &str) -> String {
    let base = input.rsplit(['/', '\\']).next().unwrap_or(fallback);
    let cleaned: String = base
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || (c as u32) < 32 { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim_end_matches('.').trim();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned.chars().take(180).collect()
    }
}

/// Joins a relative path, refusing anything that would leave `parent`.
pub fn safe_join(parent: &Path, child: &str) -> Result<PathBuf> {
    let normalized = child.replace('\\', "/");
    let mut out = parent.to_path_buf();
    for component in Path::new(normalized.trim_start_matches('/')).components() {
        match component {
            Component::Normal(part) if !part.to_string_lossy().contains(':') => out.push(part),
            Component::CurDir => {}
            _ => return Err(AppError::new("UNSAFE_PATH", tr!("Ruta insegura: {child}", "Unsafe path: {child}"))),
        }
    }
    Ok(out)
}

pub fn copy_dir(source: &Path, destination: &Path, overwrite: bool) -> Result<()> {
    std::fs::create_dir_all(destination)?;
    for entry in std::fs::read_dir(source)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_dir(&entry.path(), &target, overwrite)?;
        } else if kind.is_file() && (overwrite || !target.exists()) {
            std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

pub fn remove_path(path: &Path) -> Result<()> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() => std::fs::remove_dir_all(path)?,
        Ok(_) => std::fs::remove_file(path)?,
        Err(_) => {}
    }
    Ok(())
}

/// (name, is_dir) pairs; empty when the folder is missing.
pub fn entries(path: &Path) -> Vec<(String, bool)> {
    let Ok(read) = std::fs::read_dir(path) else {
        return Vec::new();
    };
    read.flatten()
        .filter_map(|e| {
            let kind = e.file_type().ok()?;
            (kind.is_dir() || kind.is_file()).then(|| (e.file_name().to_string_lossy().into_owned(), kind.is_dir()))
        })
        .collect()
}

pub fn modified_ms(path: &Path) -> i64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn slugify(value: &str) -> String {
    let mut out = String::new();
    for c in value.to_lowercase().chars() {
        let c = match c {
            'á' | 'à' | 'ä' | 'â' | 'ã' => 'a',
            'é' | 'è' | 'ë' | 'ê' => 'e',
            'í' | 'ì' | 'ï' | 'î' => 'i',
            'ó' | 'ò' | 'ö' | 'ô' | 'õ' => 'o',
            'ú' | 'ù' | 'ü' | 'û' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    out.trim_end_matches('-').chars().take(60).collect()
}
