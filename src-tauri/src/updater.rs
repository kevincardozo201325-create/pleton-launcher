//! Updates from GitHub releases. A release carries the installer and a `latest.yml`
//! with its hash (the format the Electron build already understood).
use crate::error::{err, AppError, Result};
use crate::{events, http, logger, settings, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;

const RELEASES: &str = "https://github.com/kevincardozo201325-create/pleton-launcher/releases";
/// `PLETON_UPDATE_API` is read at compile time only, to build update tests.
const TEST_API: Option<&str> = option_env!("PLETON_UPDATE_API");
const LATEST: &str = "https://api.github.com/repos/kevincardozo201325-create/pleton-launcher/releases/latest";

static STATUS: Mutex<Option<Value>> = Mutex::new(None);

#[derive(Clone)]
struct Installer {
    url: String,
    name: String,
    sha512: String,
}

/// The installer of the release found by the last check, and its file once downloaded.
static PENDING: Mutex<Option<Installer>> = Mutex::new(None);
static READY: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn status() -> Value {
    STATUS.lock().unwrap().clone().unwrap_or_else(|| json!({ "state": "idle" }))
}

fn set(value: Value) -> Value {
    *STATUS.lock().unwrap() = Some(value.clone());
    events::emit(events::UPDATE, value.clone());
    value
}

fn numbers(version: &str) -> Option<Vec<u64>> {
    let core = version.trim().trim_start_matches(['v', 'V']).split(['-', '+']).next()?;
    core.split('.').map(|p| p.parse().ok()).collect()
}

fn trusted(url: &str) -> bool {
    url.starts_with("https://") || TEST_API.is_some() && url.starts_with("http://127.0.0.1")
}

/// Reads `latest.yml` and returns the installer it describes, if the release has it.
async fn installer_of(release: &Value, version: &str) -> Option<Installer> {
    let assets = release["assets"].as_array()?;
    let url_of = |name: &str| {
        assets
            .iter()
            .find(|a| a["name"] == name)
            .and_then(|a| a["browser_download_url"].as_str())
            .filter(|u| trusted(u))
    };
    let bytes = http::get_bytes(url_of("latest.yml")?, 64 * 1024).await.ok()?;
    let text = String::from_utf8(bytes).ok()?;
    let field = |key: &str| {
        text.lines()
            .find_map(|l| l.strip_prefix(key))
            .map(|v| v.trim().trim_matches(['\'', '"']).to_string())
    };
    if field("version:")? != version {
        return None;
    }
    let name = util::safe_file_name(&field("path:")?, "PLETON-Setup.exe");
    let sha512 = util::hex(&B64.decode(field("sha512:")?).ok()?);
    Some(Installer { url: url_of(&name)?.to_string(), name, sha512 })
}

pub async fn check() -> Value {
    if matches!(status()["state"].as_str(), Some("downloading" | "downloaded")) {
        return status();
    }
    let current = env!("CARGO_PKG_VERSION");
    if !settings::flag_at("/updates/enabled") {
        return set(json!({ "state": "unconfigured", "version": current, "message": tr!("Las actualizaciones están desactivadas.", "Updates are turned off.") }));
    }
    set(json!({ "state": "checking", "version": current }));
    let headers = [("Accept", "application/vnd.github+json"), ("X-GitHub-Api-Version", "2022-11-28")];
    let found = http::json(TEST_API.unwrap_or(LATEST), &headers, None, 20).await.and_then(|release| {
        let tag = release["tag_name"].as_str().unwrap_or("").to_string();
        match numbers(&tag) {
            Some(latest) if release["draft"] != true && release["prerelease"] != true => Ok((latest, tag, release)),
            _ => Err(AppError::new("UNKNOWN", tr!("La última versión publicada no es válida.", "The latest published version is not valid."))),
        }
    });
    match found {
        Ok((latest, tag, release)) => {
            let url = release["html_url"].as_str().filter(|u| u.starts_with("https://")).unwrap_or(RELEASES);
            let newer = numbers(current).is_some_and(|mine| latest > mine);
            let version = tag.trim_start_matches(['v', 'V']);
            let installer = if newer { installer_of(&release, version).await } else { None };
            *PENDING.lock().unwrap() = installer;
            set(json!({
                "state": if newer { "available" } else { "not-available" }, "version": current,
                "availableVersion": version, "releaseUrl": url
            }))
        }
        Err(e) => {
            logger::warn(&format!("GitHub update check failed: {e}"));
            set(json!({ "state": "error", "version": current, "message": e.message }))
        }
    }
}

fn with_state(base: &Value, state: &str, progress: Option<u64>) -> Value {
    let mut value = base.clone();
    value["state"] = json!(state);
    value["progress"] = json!(progress);
    value
}

async fn download(installer: Installer, base: Value) {
    let target = settings::data_root().join("cache").join("update").join(&installer.name);
    let hashes = http::Hashes { sha1: None, sha256: None, sha512: Some(installer.sha512) };
    let mut last = 0;
    let result = http::download(&installer.url, &target, &hashes, None, |received, total| {
        let percent = if total > 0 { received * 100 / total } else { 0 };
        if percent > last {
            last = percent;
            set(with_state(&base, "downloading", Some(percent)));
        }
    })
    .await;
    match result {
        Ok(()) => {
            *READY.lock().unwrap() = Some(target);
            set(with_state(&base, "downloaded", Some(100)));
        }
        Err(e) => {
            logger::warn(&format!("Update download failed: {e}"));
            set(with_state(&base, "available", None));
        }
    }
}

/// First call downloads the installer; the next one runs it and closes the launcher.
pub fn install() -> Result<Value> {
    let current = status();
    match current["state"].as_str() {
        Some("downloaded") => {
            let Some(path) = READY.lock().unwrap().clone() else {
                return err("UPDATE_FAILED", tr!("El instalador descargado ya no está.", "The downloaded installer is gone."));
            };
            // /P shows only a progress bar, /R reopens PLETON when done.
            std::process::Command::new(path)
                .args(["/P", "/R", "/UPDATE"])
                .spawn()
                .map_err(|e| AppError::new("UPDATE_FAILED", e.to_string()))?;
            events::quit();
        }
        Some("available") => {
            let pending = PENDING.lock().unwrap().clone();
            if let Some(installer) = pending {
                let started = set(with_state(&current, "downloading", Some(0)));
                tokio::spawn(download(installer, current));
                return Ok(started);
            }
            if let Some(url) = current["releaseUrl"].as_str() {
                open::that_detached(url).map_err(|e| AppError::new("OPEN_PATH_FAILED", e.to_string()))?;
            }
        }
        _ => {}
    }
    Ok(status())
}
