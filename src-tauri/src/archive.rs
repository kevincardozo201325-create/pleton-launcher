//! ZIP helpers. Every entry is untrusted.
use crate::error::{err, Result};
use std::io::Read;
use std::path::Path;

pub type Zip = zip::ZipArchive<std::fs::File>;

pub fn open(path: &Path) -> Result<Zip> {
    Ok(zip::ZipArchive::new(std::fs::File::open(path)?)?)
}

pub fn names(zip: &Zip) -> Vec<String> {
    zip.file_names().filter_map(|name| name.ok()).map(|name| name.into_owned()).collect()
}

pub fn read(zip: &mut Zip, name: &str, limit: u64) -> Option<Vec<u8>> {
    let entry = zip.by_name(name).ok()?;
    if entry.size() == 0 || entry.size() > limit {
        return None;
    }
    let mut out = Vec::new();
    entry.take(limit + 1).read_to_end(&mut out).ok()?;
    (out.len() as u64 <= limit).then_some(out)
}

pub fn read_text(zip: &mut Zip, name: &str) -> Option<String> {
    read(zip, name, 1024 * 1024).map(|b| String::from_utf8_lossy(&b).trim_start_matches('\u{feff}').to_string())
}

/// Splits an entry name, rejecting anything that could escape the target.
pub fn segments(name: &str) -> Result<Vec<&str>> {
    let parts: Vec<&str> = name.split(['/', '\\']).filter(|s| !s.is_empty() && *s != ".").collect();
    let unsafe_entry = name.starts_with(['/', '\\'])
        || name.contains([':', '\0'])
        // Windows ignores trailing dots and spaces, so ".. " can also mean "..".
        || parts.iter().any(|s| s.chars().all(|c| c == '.' || c == ' '));
    if unsafe_entry {
        return err("ARCHIVE_UNSAFE", tr!("Entrada insegura en el archivo comprimido: {name}", "Unsafe archive entry: {name}"));
    }
    Ok(parts)
}

/// Extracts entries whose name starts with `prefix` (which is stripped).
pub fn extract_prefix(archive: &Path, target: &Path, prefix: &str) -> Result<usize> {
    std::fs::create_dir_all(target)?;
    let mut zip = open(archive)?;
    let mut count = 0;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index)?;
        let name = entry.name()?.into_owned();
        if name.starts_with("__MACOSX/") {
            continue;
        }
        let Some(rest) = name.strip_prefix(prefix) else { continue };
        if entry.is_symlink() {
            return err("ARCHIVE_UNSAFE", tr!("El archivo comprimido contiene un enlace simbólico: {name}", "Archive contains a symbolic link: {name}"));
        }
        let parts = segments(rest)?;
        if parts.is_empty() {
            continue;
        }
        let destination = parts.iter().fold(target.to_path_buf(), |p, s| p.join(s));
        if entry.is_dir() || name.ends_with('\\') {
            std::fs::create_dir_all(&destination)?;
            continue;
        }
        if let Some(parent) = destination.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let declared = entry.size();
        let mut file = std::fs::File::create(&destination)?;
        let written = std::io::copy(&mut (&mut entry).take(declared + 1), &mut file)?;
        if written != declared {
            return err("ARCHIVE_INVALID", tr!("Una entrada del archivo comprimido no coincide con su tamaño: {name}", "Archive entry does not match its declared size: {name}"));
        }
        count += 1;
    }
    Ok(count)
}

pub fn extract(archive: &Path, target: &Path) -> Result<usize> {
    extract_prefix(archive, target, "")
}
