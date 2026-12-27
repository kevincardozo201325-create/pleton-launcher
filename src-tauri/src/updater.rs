//! Update check against GitHub releases. The Rust build does not self-install yet:
//! "install" opens the release page.
use crate::error::{AppError, Result};
use crate::{events, http, logger, settings};
use serde_json::{json, Value};
use std::sync::Mutex;

const RELEASES: &str = "https://github.com/kevincardozo201325-create/pleton-launcher/releases";
const LATEST: &str = "https://api.github.com/repos/kevincardozo201325-create/pleton-launcher/releases/latest";

static STATUS: Mutex<Option<Value>> = Mutex::new(None);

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

pub async fn check() -> Value {
    let current = env!("CARGO_PKG_VERSION");
    if !settings::flag_at("/updates/enabled") {
        return set(json!({ "state": "unconfigured", "version": current, "message": "Las actualizaciones están desactivadas." }));
    }
    set(json!({ "state": "checking", "version": current }));
    let headers = [("Accept", "application/vnd.github+json"), ("X-GitHub-Api-Version", "2022-11-28")];
    let found = http::json(LATEST, &headers, None, 20).await.and_then(|release| {
        let tag = release["tag_name"].as_str().unwrap_or("").to_string();
        match numbers(&tag) {
            Some(latest) if release["draft"] != true && release["prerelease"] != true => Ok((latest, tag, release)),
            _ => Err(AppError::new("UNKNOWN", "La última versión publicada no es válida.")),
        }
    });
    match found {
        Ok((latest, tag, release)) => {
            let url = release["html_url"].as_str().filter(|u| u.starts_with("https://")).unwrap_or(RELEASES);
            let newer = numbers(current).is_some_and(|mine| latest > mine);
            set(json!({
                "state": if newer { "available" } else { "not-available" }, "version": current,
                "availableVersion": tag.trim_start_matches(['v', 'V']), "releaseUrl": url
            }))
        }
        Err(e) => {
            logger::warn(&format!("GitHub update check failed: {e}"));
            set(json!({ "state": "error", "version": current, "message": e.message }))
        }
    }
}

pub fn install() -> Result<Value> {
    let current = status();
    if let Some(url) = current["releaseUrl"].as_str() {
        open::that_detached(url).map_err(|e| AppError::new("OPEN_PATH_FAILED", e.to_string()))?;
    }
    Ok(current)
}
