//! Same folders the Electron build used, so existing data is picked up as is.
use std::path::{Path, PathBuf};

fn app_data() -> PathBuf {
    std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."))
}

pub fn config_dir() -> PathBuf {
    match std::env::var_os("PLETON_CONFIG_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => app_data().join("pleton"),
    }
}

pub fn default_data_root() -> PathBuf {
    app_data().join("PLETON").join("data")
}

pub fn java_root(root: &Path) -> PathBuf {
    root.join("java")
}
pub fn instances_root(root: &Path) -> PathBuf {
    root.join("instances")
}
pub fn profile_dir(root: &Path, id: &str) -> PathBuf {
    instances_root(root).join(id)
}
pub fn profile_game_dir(root: &Path, id: &str) -> PathBuf {
    profile_dir(root, id).join("game")
}
pub fn profile_file(root: &Path, id: &str) -> PathBuf {
    profile_dir(root, id).join("profile.json")
}
pub fn runtimes_root(root: &Path) -> PathBuf {
    root.join("runtimes")
}
pub fn cache_root(root: &Path) -> PathBuf {
    root.join("cache")
}
pub fn downloads_root(root: &Path) -> PathBuf {
    root.join("cache").join("downloads")
}
pub fn auth_cache_dir() -> PathBuf {
    config_dir().join("auth")
}
pub fn accounts_file() -> PathBuf {
    config_dir().join("accounts.json")
}
pub fn favorites_file() -> PathBuf {
    config_dir().join("favorites.json")
}
pub fn download_history_file() -> PathBuf {
    config_dir().join("download-history.json")
}
pub fn settings_file() -> PathBuf {
    config_dir().join("settings.json")
}
pub fn secrets_file() -> PathBuf {
    config_dir().join("secrets.bin")
}
