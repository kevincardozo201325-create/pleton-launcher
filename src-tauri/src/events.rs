//! Messages pushed to the interface.
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};

static APP: OnceLock<AppHandle> = OnceLock::new();

pub const DOWNLOADS: &str = "pleton:event:downloads";
pub const GAME_STATE: &str = "pleton:event:game-state";
pub const GAME_LOG: &str = "pleton:event:game-log";
pub const GAME_EXIT: &str = "pleton:event:game-exit";
pub const DEVICE_CODE: &str = "pleton:event:auth-device-code";
pub const AUTH_STATE: &str = "pleton:event:auth-state";
pub const PROFILES: &str = "pleton:event:profiles";
pub const SETTINGS: &str = "pleton:event:settings";
pub const TOAST: &str = "pleton:event:toast";
pub const BEDROCK: &str = "pleton:event:bedrock";
pub const UPDATE: &str = "pleton:event:update";
pub const WINDOW_MAXIMIZED: &str = "pleton:event:window-maximized";

pub fn init(app: AppHandle) {
    let _ = APP.set(app);
}

pub fn emit<T: Serialize + Clone>(event: &str, payload: T) {
    if let Some(app) = APP.get() {
        let _ = app.emit(event, payload);
    }
}

pub fn toast_key(kind: &str, title_key: &str, message_key: Option<&str>, params: Value) {
    emit(
        TOAST,
        json!({
            "kind": kind,
            "title": title_key,
            "message": message_key,
            "titleKey": title_key,
            "messageKey": message_key,
            "params": params,
            "durationMs": if kind == "error" { 7000 } else { 4500 }
        }),
    );
}

/// Closes the launcher shortly, leaving time to answer the current call.
pub fn quit() {
    if let Some(app) = APP.get().cloned() {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(400)).await;
            app.exit(0);
        });
    }
}
