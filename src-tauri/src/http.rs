//! HTTP with retries and verified file downloads.
use crate::error::{err, AppError, Result};
use crate::util;
use futures_util::StreamExt;
use serde_json::Value;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::LazyLock;
use std::time::Duration;

pub const USER_AGENT: &str = "PLETON/1.0.0 (Minecraft desktop launcher)";

pub static CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(20))
        .build()
        .expect("HTTP client")
});

fn host(url: &str) -> String {
    reqwest::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default()
}

/// Sends a JSON request, retrying network failures and 5xx answers.
pub async fn json(url: &str, headers: &[(&str, &str)], body: Option<&Value>, timeout_secs: u64) -> Result<Value> {
    let mut last = String::new();
    for attempt in 0..=2u64 {
        let mut request = match body {
            Some(b) => CLIENT.post(url).json(b),
            None => CLIENT.get(url),
        };
        request = request.header("Accept", "application/json").timeout(Duration::from_secs(timeout_secs));
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        match request.send().await {
            Ok(response) => {
                let status = response.status();
                if status.is_success() {
                    return Ok(response.json().await?);
                }
                if status.as_u16() == 429 {
                    return err("RATE_LIMITED", tr!("El proveedor limitó las peticiones. Vuelve a intentarlo en un momento.", "Rate limited by the provider. Try again in a moment."));
                }
                if status.is_server_error() && attempt < 2 {
                    tokio::time::sleep(Duration::from_millis(600 * (attempt + 1))).await;
                    continue;
                }
                let code = if matches!(status.as_u16(), 401 | 403) { "FORBIDDEN" } else { "HTTP_ERROR" };
                return err(code, tr!("HTTP {} desde {}", "HTTP {} from {}", status.as_u16(), host(url)));
            }
            Err(e) => {
                last = e.without_url().to_string();
                if attempt < 2 {
                    tokio::time::sleep(Duration::from_millis(500 * (attempt + 1))).await;
                }
            }
        }
    }
    err("NETWORK", tr!("No se pudo conectar con {}: {last}", "Could not reach {}: {last}", host(url)))
}

pub async fn get_json(url: &str) -> Result<Value> {
    json(url, &[], None, 25).await
}

pub async fn get_bytes(url: &str, max: usize) -> Result<Vec<u8>> {
    let response = CLIENT.get(url).timeout(Duration::from_secs(60)).send().await?.error_for_status()?;
    let mut stream = response.bytes_stream();
    let mut out = Vec::new();
    while let Some(chunk) = stream.next().await {
        out.extend_from_slice(&chunk?);
        if out.len() > max {
            return err("DOWNLOAD_FAILED", tr!("El archivo es más grande de lo esperado.", "The file is larger than expected."));
        }
    }
    Ok(out)
}

#[derive(Default, Clone)]
pub struct Hashes {
    pub sha1: Option<String>,
    pub sha256: Option<String>,
    pub sha512: Option<String>,
}

impl Hashes {
    pub fn sha1(value: Option<&str>) -> Self {
        Self { sha1: value.map(str::to_string), ..Default::default() }
    }

    /// True when the file exists and matches the strongest hash available.
    pub fn matches(&self, path: &Path) -> bool {
        let expected = [("sha1", &self.sha1), ("sha512", &self.sha512), ("sha256", &self.sha256)];
        for (algorithm, value) in expected {
            if let Some(value) = value {
                return util::hash_file(path, algorithm).is_ok_and(|h| h.eq_ignore_ascii_case(value));
            }
        }
        path.is_file()
    }
}

/// Downloads to `<destination>.part`, verifies it and moves it into place.
pub async fn download(
    url: &str,
    destination: &Path,
    hashes: &Hashes,
    cancel: Option<&AtomicBool>,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<()> {
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let pending = PathBuf::from(format!("{}.part", destination.display()));
    let result: Result<()> = async {
        let response = CLIENT.get(url).send().await?;
        if !response.status().is_success() {
            return err("DOWNLOAD_FAILED", tr!("La descarga falló con HTTP {}", "Download failed with HTTP {}", response.status().as_u16()));
        }
        let total = response.content_length().unwrap_or(0);
        let mut received = 0u64;
        let mut file = std::fs::File::create(&pending)?;
        let mut stream = response.bytes_stream();
        loop {
            // A stalled connection must not hang the whole install.
            let next = tokio::time::timeout(Duration::from_secs(60), stream.next())
                .await
                .map_err(|_| AppError::new("TIMEOUT", tr!("La descarga dejó de responder.", "The download stopped responding.")))?;
            let Some(chunk) = next else { break };
            if cancel.is_some_and(|c| c.load(Ordering::Relaxed)) {
                return err("ABORTED", tr!("Descarga cancelada.", "Download cancelled."));
            }
            let chunk = chunk?;
            file.write_all(&chunk)?;
            received += chunk.len() as u64;
            on_progress(received, total);
        }
        drop(file);
        if !hashes.matches(&pending) {
            return err("CHECKSUM_MISMATCH", tr!("El archivo descargado no pasó la verificación de integridad.", "The downloaded file failed integrity verification."));
        }
        let _ = std::fs::remove_file(destination);
        std::fs::rename(&pending, destination)?;
        Ok(())
    }
    .await;
    if result.is_err() {
        let _ = std::fs::remove_file(&pending);
    }
    result
}
