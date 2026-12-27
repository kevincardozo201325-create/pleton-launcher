//! Plain text log at %APPDATA%\pleton\logs\pleton.log with secrets redacted.
use crate::paths;
use regex::Regex;
use serde_json::{json, Value};
use std::io::Write;
use std::path::PathBuf;
use std::sync::LazyLock;

const MAX_LOG_BYTES: u64 = 4 * 1024 * 1024;

static SECRETS: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    [
        r#"(?i)(access[_-]?token["'=:\s]+)[A-Za-z0-9._~+/=-]{20,}"#,
        r#"(?i)(refresh[_-]?token["'=:\s]+)[A-Za-z0-9._~+/=-]{20,}"#,
        r#"(?i)(Bearer\s+)[A-Za-z0-9._~+/=-]{20,}"#,
        r#"(?i)(x-api-key["'=:\s]+)[^\s"']+"#,
    ]
    .iter()
    .filter_map(|p| Regex::new(p).ok())
    .collect()
});

fn log_file() -> PathBuf {
    paths::config_dir().join("logs").join("pleton.log")
}

pub fn init() {
    let file = log_file();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
        if std::fs::metadata(&file).is_ok_and(|m| m.len() > MAX_LOG_BYTES) {
            let _ = std::fs::rename(&file, dir.join(format!("pleton-{}.log", chrono::Utc::now().timestamp_millis())));
        }
    }
    info(&format!("PLETON starting {} (Rust)", env!("CARGO_PKG_VERSION")));
}

fn write(level: &str, message: &str) {
    let mut line = format!("{} [{level}] {message}", crate::util::now_iso());
    for re in SECRETS.iter() {
        line = re.replace_all(&line, "${1}[redacted]").into_owned();
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(log_file()) {
        let _ = writeln!(f, "{line}");
    }
}

pub fn info(message: &str) {
    write("INFO", message);
}
pub fn warn(message: &str) {
    write("WARN", message);
}
pub fn error(message: &str) {
    write("ERROR", message);
}

pub fn read() -> Value {
    let file = log_file();
    let content = match std::fs::read(&file) {
        Ok(bytes) => {
            let text = String::from_utf8_lossy(&bytes).into_owned();
            let lines: Vec<&str> = text.lines().collect();
            lines[lines.len().saturating_sub(800)..].join("\n")
        }
        Err(e) => format!("No log available: {e}"),
    };
    json!({ "path": file, "content": content })
}
