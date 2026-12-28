//! Download queue plus long "operations" (installs, launches) shown in the Downloads page.
use crate::error::{err, AppError, Result};
use crate::{events, http, logger, paths, util};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Notify;

const ACTIVE: [&str; 5] = ["queued", "downloading", "paused", "verifying", "installing"];
const MAX_HISTORY: usize = 250;

struct Item {
    view: Value,
    url: Option<String>,
    hashes: http::Hashes,
    stop: Arc<AtomicBool>,
}

#[derive(Default)]
struct State {
    items: Vec<Item>,
    running: usize,
    concurrency: usize,
    emit_pending: bool,
}

static STATE: LazyLock<Mutex<State>> = LazyLock::new(Default::default);
static CHANGED: LazyLock<Notify> = LazyLock::new(Notify::new);

fn status(item: &Item) -> &str {
    item.view["status"].as_str().unwrap_or("")
}

fn find<'a>(state: &'a mut State, id: &str) -> Option<&'a mut Item> {
    state.items.iter_mut().find(|i| i.view["id"] == id)
}

fn order_key(view: &Value) -> (bool, i64) {
    let active = ACTIVE.contains(&view["status"].as_str().unwrap_or(""));
    let at = view["completedAt"].as_i64().or(view["createdAt"].as_i64()).unwrap_or(0);
    (!active, -at)
}

pub fn list() -> Vec<Value> {
    let mut views: Vec<Value> = STATE.lock().unwrap().items.iter().map(|i| i.view.clone()).collect();
    views.sort_by_key(order_key);
    views
}

fn emit() {
    events::emit(events::DOWNLOADS, list());
    CHANGED.notify_waiters();
}

fn schedule_emit() {
    let mut state = STATE.lock().unwrap();
    if state.emit_pending {
        return;
    }
    state.emit_pending = true;
    tokio::spawn(async {
        tokio::time::sleep(Duration::from_millis(250)).await;
        STATE.lock().unwrap().emit_pending = false;
        emit();
    });
}

fn persist() {
    let history: Vec<Value> = {
        let state = STATE.lock().unwrap();
        state
            .items
            .iter()
            .filter(|i| !ACTIVE.contains(&status(i)))
            .map(|i| {
                let mut v = i.view.clone();
                v["url"] = json!(i.url);
                v["sha1"] = json!(i.hashes.sha1);
                v["sha256"] = json!(i.hashes.sha256);
                v["sha512"] = json!(i.hashes.sha512);
                v
            })
            .collect()
    };
    if let Err(e) = util::write_json(&paths::download_history_file(), &history) {
        logger::error(&format!("Failed to persist download history: {e}"));
    }
}

pub fn init(concurrency: i64) {
    let stored: Vec<Value> = util::read_json(&paths::download_history_file());
    let mut items: Vec<Item> = stored
        .into_iter()
        .filter(|v| v["id"].is_string())
        .map(|mut view| {
            let hashes = http::Hashes {
                sha1: view["sha1"].as_str().map(str::to_string),
                sha256: view["sha256"].as_str().map(str::to_string),
                sha512: view["sha512"].as_str().map(str::to_string),
            };
            let url = view["url"].as_str().map(str::to_string);
            if let Some(o) = view.as_object_mut() {
                for key in ["url", "headers", "sha1", "sha256", "sha512"] {
                    o.remove(key);
                }
            }
            if ACTIVE.contains(&view["status"].as_str().unwrap_or("")) {
                view["status"] = json!("failed");
                view["error"] = json!("The launcher was closed before this download finished.");
            }
            view["speedBps"] = json!(0);
            view["etaSeconds"] = Value::Null;
            Item { view, url, hashes, stop: Default::default() }
        })
        .collect();
    items.sort_by_key(|i| order_key(&i.view));
    items.truncate(MAX_HISTORY);
    let mut state = STATE.lock().unwrap();
    state.items = items;
    state.concurrency = concurrency.clamp(1, 8) as usize;
}

pub fn set_concurrency(value: i64) {
    STATE.lock().unwrap().concurrency = value.clamp(1, 8) as usize;
    pump();
}

fn blank(title: &str, subtitle: &str, kind: &str) -> Value {
    json!({
        "id": util::uuid(), "title": title, "subtitle": subtitle, "kind": kind,
        "status": "queued", "progress": 0, "downloadedBytes": 0, "totalBytes": 0, "speedBps": 0,
        "etaSeconds": null, "resumable": false, "indeterminate": false,
        "createdAt": util::now_ms(), "stage": "queued"
    })
}

pub struct Request {
    pub title: String,
    pub subtitle: String,
    pub provider: String,
    pub kind: String,
    pub url: String,
    pub destination: std::path::PathBuf,
    pub size: u64,
    pub hashes: http::Hashes,
    pub icon_url: Option<String>,
    /// (id, title) used by the Downloads page to group files.
    pub batch: (String, String),
}

/// Queues a file and returns its id. A file that is already valid completes at once.
pub fn enqueue(request: Request) -> Result<String> {
    if !request.url.starts_with("https://") {
        return err("UNSAFE_URL", tr!("Solo se permiten descargas por HTTPS.", "Only HTTPS downloads are allowed."));
    }
    let destination = request.destination.to_string_lossy().into_owned();
    {
        let state = STATE.lock().unwrap();
        if let Some(existing) = state.items.iter().find(|i| {
            ACTIVE.contains(&status(i))
                && i.view["destination"].as_str().is_some_and(|d| d.eq_ignore_ascii_case(&destination))
        }) {
            return Ok(existing.view["id"].as_str().unwrap_or_default().to_string());
        }
    }
    let mut view = blank(&request.title, &request.subtitle, &request.kind);
    if !request.provider.is_empty() {
        view["provider"] = json!(request.provider);
    }
    view["batchId"] = json!(request.batch.0);
    view["batchTitle"] = json!(request.batch.1);
    view["destination"] = json!(destination);
    view["totalBytes"] = json!(request.size);
    view["iconUrl"] = json!(request.icon_url);
    let has_hash = request.hashes.sha1.is_some() || request.hashes.sha512.is_some() || request.hashes.sha256.is_some();
    if has_hash && request.destination.is_file() && request.hashes.matches(&request.destination) {
        view["status"] = json!("completed");
        view["progress"] = json!(100);
        view["downloadedBytes"] = json!(request.size);
        view["completedAt"] = json!(util::now_ms());
        view["stage"] = json!("verified");
    }
    let id = view["id"].as_str().unwrap_or_default().to_string();
    STATE.lock().unwrap().items.push(Item { view, url: Some(request.url), hashes: request.hashes, stop: Default::default() });
    emit();
    pump();
    persist();
    Ok(id)
}

fn pump() {
    loop {
        let job = {
            let mut state = STATE.lock().unwrap();
            if state.running >= state.concurrency {
                return;
            }
            let Some(item) = state.items.iter_mut().find(|i| status(i) == "queued" && i.url.is_some()) else { return };
            item.view["status"] = json!("downloading");
            item.view["stage"] = json!("downloading");
            item.view["error"] = Value::Null;
            item.stop = Default::default();
            let job = (
                item.view["id"].as_str().unwrap_or_default().to_string(),
                item.url.clone().unwrap_or_default(),
                std::path::PathBuf::from(item.view["destination"].as_str().unwrap_or_default()),
                item.hashes.clone(),
                item.stop.clone(),
            );
            state.running += 1;
            job
        };
        tokio::spawn(async move {
            run(job).await;
            STATE.lock().unwrap().running -= 1;
            pump();
        });
    }
}

async fn run(job: (String, String, std::path::PathBuf, http::Hashes, Arc<AtomicBool>)) {
    let (id, url, destination, hashes, stop) = job;
    emit();
    let mut sample = (Instant::now(), 0u64);
    let result = http::download(&url, &destination, &hashes, Some(&stop), |received, total| {
        let elapsed = sample.0.elapsed().as_secs_f64();
        if elapsed < 0.5 {
            return;
        }
        let speed = (received - sample.1) as f64 / elapsed;
        sample = (Instant::now(), received);
        if let Some(item) = find(&mut STATE.lock().unwrap(), &id) {
            item.view["downloadedBytes"] = json!(received);
            item.view["speedBps"] = json!(speed);
            item.view["indeterminate"] = json!(total == 0);
            if total > 0 {
                item.view["totalBytes"] = json!(total);
                item.view["progress"] = json!((received as f64 / total as f64 * 100.0).min(99.9));
                item.view["etaSeconds"] = json!(((total.saturating_sub(received)) as f64 / speed.max(1.0)).ceil());
            }
        }
        schedule_emit();
    })
    .await;
    if let Some(item) = find(&mut STATE.lock().unwrap(), &id) {
        item.view["speedBps"] = json!(0);
        // Pause and cancel set their own status before stopping the transfer.
        if status(item) == "downloading" {
            match &result {
                Ok(()) => {
                    item.view["status"] = json!("completed");
                    item.view["stage"] = json!("completed");
                    item.view["progress"] = json!(100);
                    item.view["etaSeconds"] = json!(0);
                }
                Err(e) => {
                    item.view["status"] = json!("failed");
                    item.view["stage"] = json!("failed");
                    item.view["error"] = json!(e.message);
                    logger::error(&format!("Download failed: {e}"));
                }
            }
            item.view["completedAt"] = json!(util::now_ms());
        }
    }
    emit();
    persist();
}

/// Waits until the download leaves the active states.
pub async fn wait_for(id: &str) -> Result<()> {
    loop {
        let changed = CHANGED.notified();
        let current = find(&mut STATE.lock().unwrap(), id).map(|i| (status(i).to_string(), i.view["error"].as_str().map(str::to_string)));
        match current {
            None => return err("DOWNLOAD_NOT_FOUND", tr!("No se encontró la descarga.", "Download not found.")),
            Some((s, _)) if s == "completed" => return Ok(()),
            Some((s, e)) if s == "failed" || s == "cancelled" => {
                return err("DOWNLOAD_FAILED", e.unwrap_or_else(|| tr!("Descarga cancelada.", "Download cancelled.").to_string()))
            }
            _ => {
                let _ = tokio::time::timeout(Duration::from_millis(500), changed).await;
            }
        }
    }
}

fn set_status(id: &str, from: &[&str], to: &str) {
    if let Some(item) = find(&mut STATE.lock().unwrap(), id) {
        if !from.contains(&status(item)) {
            return;
        }
        item.view["status"] = json!(to);
        item.view["stage"] = json!(to);
        item.view["speedBps"] = json!(0);
        item.view["etaSeconds"] = Value::Null;
        if to == "queued" {
            item.view["progress"] = json!(0);
            item.view["downloadedBytes"] = json!(0);
            item.view["error"] = Value::Null;
        } else {
            item.stop.store(true, Ordering::Relaxed);
            if to == "cancelled" {
                item.view["completedAt"] = json!(util::now_ms());
            }
        }
    }
    emit();
    pump();
    persist();
}

pub fn pause(id: &str) {
    set_status(id, &["queued", "downloading"], "paused");
}

pub fn resume(id: &str) {
    set_status(id, &["paused", "failed", "cancelled"], "queued");
}

pub fn cancel(id: &str) {
    set_status(id, &["queued", "downloading", "paused", "installing", "verifying"], "cancelled");
}

pub fn clear_history() {
    STATE.lock().unwrap().items.retain(|i| ACTIVE.contains(&status(i)));
    emit();
    persist();
}

/// A tracked install or launch. It fails on drop unless completed.
pub struct Operation {
    id: String,
    done: bool,
}

impl Operation {
    pub fn new(title: &str, subtitle: &str, kind: &str) -> Self {
        let mut view = blank(title, subtitle, kind);
        view["provider"] = json!("pleton");
        view["status"] = json!("installing");
        view["stage"] = json!("starting");
        view["indeterminate"] = json!(true);
        view["meta"] = json!({ "operation": true });
        let id = view["id"].as_str().unwrap_or_default().to_string();
        STATE.lock().unwrap().items.push(Item { view, url: None, hashes: Default::default(), stop: Default::default() });
        emit();
        Self { id, done: false }
    }

    pub fn handle(&self) -> Progress {
        Progress { id: self.id.clone() }
    }

    fn finish(&mut self, status: &str, stage: &str, error: Option<&AppError>) {
        self.done = true;
        if let Some(item) = find(&mut STATE.lock().unwrap(), &self.id) {
            if item.view["status"] == "installing" {
                item.view["status"] = json!(status);
                item.view["stage"] = json!(stage);
                item.view["completedAt"] = json!(util::now_ms());
                if let Some(e) = error {
                    item.view["error"] = json!(e.message);
                } else {
                    item.view["progress"] = json!(100);
                }
            }
        }
        emit();
        persist();
    }

    /// Records the outcome and passes it through.
    pub fn close<T>(mut self, result: Result<T>, stage: &str) -> Result<T> {
        match &result {
            Ok(_) => self.finish("completed", stage, None),
            Err(e) => self.finish("failed", "failed", Some(e)),
        }
        result
    }
}

impl Drop for Operation {
    fn drop(&mut self) {
        if !self.done {
            self.finish("failed", "failed", Some(&AppError::new("OPERATION_FAILED", tr!("Interrumpido.", "Interrupted."))));
        }
    }
}

#[derive(Clone)]
pub struct Progress {
    id: String,
}

impl Progress {
    pub fn stage(&self, stage: &str, progress: Option<f64>) {
        if let Some(item) = find(&mut STATE.lock().unwrap(), &self.id) {
            item.view["stage"] = json!(stage);
            item.view["indeterminate"] = json!(progress.is_none());
            if let Some(p) = progress {
                item.view["progress"] = json!(p.clamp(0.0, 100.0));
            }
        }
        schedule_emit();
    }
}
