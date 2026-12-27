//! Application error with the same codes the interface already understands.
use std::fmt;

#[derive(Debug, Clone)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.to_string(), message: message.into() }
    }
}

pub fn err<T>(code: &str, message: impl Into<String>) -> Result<T> {
    Err(AppError::new(code, message))
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for AppError {}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        let code = match e.kind() {
            std::io::ErrorKind::NotFound => "FILE_NOT_FOUND",
            std::io::ErrorKind::PermissionDenied => "ACCESS_DENIED",
            std::io::ErrorKind::TimedOut => "TIMEOUT",
            _ => "UNKNOWN",
        };
        AppError::new(code, e.to_string())
    }
}

impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        let code = if e.is_timeout() {
            "TIMEOUT"
        } else {
            match e.status().map(|s| s.as_u16()) {
                Some(401) => "UNAUTHORIZED",
                Some(403) => "FORBIDDEN",
                Some(404) => "NOT_FOUND",
                _ => "NETWORK",
            }
        };
        AppError::new(code, e.without_url().to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::new("UNKNOWN", e.to_string())
    }
}

impl From<zip::result::ZipError> for AppError {
    fn from(e: zip::result::ZipError) -> Self {
        AppError::new("ARCHIVE_INVALID", e.to_string())
    }
}
