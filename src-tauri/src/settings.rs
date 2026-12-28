//! Launcher settings, kept as JSON in the same shape the interface uses.
use crate::error::Result;
use crate::{events, logger, paths, util};
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex};

pub const DEFAULT_JVM_ARGS: &str = "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Dfile.encoding=UTF-8";
pub const MIN_MEMORY_MB: i64 = 1024;
pub const MAX_MEMORY_MB: i64 = 65536;

const BUILTIN_FONTS: [&str; 9] = [
    "pleton", "inter", "segoe", "mono", "space-grotesk", "manrope", "outfit", "jetbrains-mono", "roboto-slab",
];

static DATA: LazyLock<Mutex<Value>> = LazyLock::new(|| Mutex::new(defaults()));

pub fn defaults() -> Value {
    json!({
        "version": 1,
        "onboarded": false,
        "locale": "es",
        "theme": "dark",
        "fontFamily": "pleton",
        "animations": true,
        "mascot": false,
        "editions": { "java": true, "bedrock": true },
        "dataRoot": paths::default_data_root(),
        "defaultEdition": "java",
        "activeAccountId": null,
        "defaultProfileId": null,
        "java": {
            "defaultMemoryMb": 4096,
            "defaultJvmArgs": DEFAULT_JVM_ARGS,
            "defaultJavaPath": null,
            "resolution": { "width": 1280, "height": 720, "fullscreen": false },
            "closeLauncherOnPlay": false,
            "showSnapshots": false
        },
        "downloads": { "concurrency": 3 },
        "updates": { "enabled": true },
        "curseforge": { "enabled": true },
        "advanced": { "useSystemJava": true }
    })
}

fn object(value: &Value) -> Map<String, Value> {
    value.as_object().cloned().unwrap_or_default()
}

/// Shallow merge of `input` over `base`, one level deeper for the nested groups.
fn merge(base: &Value, input: &Value) -> Value {
    let mut out = object(base);
    for (key, value) in object(input) {
        if matches!(key.as_str(), "editions" | "java" | "downloads" | "updates" | "curseforge" | "advanced") {
            let mut group = out.get(&key).map(object).unwrap_or_default();
            group.extend(object(&value));
            out.insert(key, Value::Object(group));
        } else {
            out.insert(key, value);
        }
    }
    Value::Object(out)
}

pub fn clamp(value: &Value, min: i64, max: i64, fallback: i64) -> i64 {
    value.as_f64().map(|v| v.round() as i64).unwrap_or(fallback).clamp(min, max)
}

fn is_font_id(value: &str) -> bool {
    BUILTIN_FONTS.contains(&value) || value.strip_prefix("custom:").is_some_and(|id| uuid::Uuid::parse_str(id).is_ok())
}

fn sanitize(input: &Value) -> Value {
    let mut s = merge(&defaults(), input);
    let flag = |v: &Value| v.as_bool().unwrap_or(false);
    s["version"] = json!(1);
    if s["locale"] != "en" {
        s["locale"] = json!("es");
    }
    if s["theme"] != "light" {
        s["theme"] = json!("dark");
    }
    if !s["fontFamily"].as_str().is_some_and(is_font_id) {
        s["fontFamily"] = json!("pleton");
    }
    if let Some(o) = s.as_object_mut() {
        o.remove("minecraftStyle");
    }
    s["animations"] = json!(flag(&s["animations"]));
    s["mascot"] = json!(flag(&s["mascot"]));
    let mut java = flag(&s["editions"]["java"]);
    let bedrock = flag(&s["editions"]["bedrock"]);
    if !java && !bedrock {
        java = true;
    }
    s["editions"] = json!({ "java": java, "bedrock": bedrock });
    let wanted = s["defaultEdition"].as_str().unwrap_or("");
    if !((wanted == "java" && java) || (wanted == "bedrock" && bedrock)) {
        s["defaultEdition"] = json!(if java { "java" } else { "bedrock" });
    }
    s["java"]["defaultMemoryMb"] = json!(clamp(&s["java"]["defaultMemoryMb"], MIN_MEMORY_MB, MAX_MEMORY_MB, 4096));
    let res = s["java"]["resolution"].clone();
    s["java"]["resolution"] = json!({
        "width": clamp(&res["width"], 320, 7680, 1280),
        "height": clamp(&res["height"], 240, 4320, 720),
        "fullscreen": flag(&res["fullscreen"])
    });
    if !s["java"]["defaultJvmArgs"].is_string() {
        s["java"]["defaultJvmArgs"] = json!(DEFAULT_JVM_ARGS);
    }
    s["java"]["showSnapshots"] = json!(flag(&s["java"]["showSnapshots"]));
    s["downloads"]["concurrency"] = json!(clamp(&s["downloads"]["concurrency"], 1, 8, 3));
    s["updates"] = json!({ "enabled": flag(&s["updates"]["enabled"]) });
    s["curseforge"]["enabled"] = json!(flag(&s["curseforge"]["enabled"]));
    s["advanced"]["useSystemJava"] = json!(flag(&s["advanced"]["useSystemJava"]));
    if !s["dataRoot"].as_str().is_some_and(|d| !d.is_empty()) {
        s["dataRoot"] = json!(paths::default_data_root());
    }
    s
}

pub fn init() {
    let raw: Value = util::read_json(&paths::settings_file());
    *DATA.lock().unwrap() = sanitize(&raw);
    ensure_directories();
    persist();
    logger::info(&format!("Settings loaded, data root {}", data_root().display()));
}

/// Whether the interface is in English. Spanish is the default.
pub fn english() -> bool {
    DATA.lock().unwrap()["locale"] == "en"
}

pub fn get() -> Value {
    DATA.lock().unwrap().clone()
}

pub fn data_root() -> PathBuf {
    PathBuf::from(DATA.lock().unwrap()["dataRoot"].as_str().unwrap_or_default())
}

pub fn str_at(pointer: &str) -> Option<String> {
    DATA.lock().unwrap().pointer(pointer).and_then(Value::as_str).map(str::to_string)
}

pub fn flag_at(pointer: &str) -> bool {
    DATA.lock().unwrap().pointer(pointer).and_then(Value::as_bool).unwrap_or(false)
}

fn ensure_directories() {
    let root = data_root();
    for dir in [root.clone(), paths::java_root(&root), paths::instances_root(&root), paths::runtimes_root(&root), paths::config_dir()] {
        let _ = std::fs::create_dir_all(dir);
    }
}

fn persist() {
    let data = DATA.lock().unwrap();
    if let Err(e) = util::write_json(&paths::settings_file(), &*data) {
        logger::error(&format!("Failed to persist settings: {e}"));
    }
}

fn changed() -> Value {
    persist();
    let next = get();
    events::emit(events::SETTINGS, next.clone());
    next
}

pub fn update(patch: &Value) -> Result<Value> {
    {
        let mut data = DATA.lock().unwrap();
        let mut top = object(&data);
        top.extend(object(patch));
        let mut next = sanitize(&Value::Object(top));
        for key in ["onboarded", "activeAccountId", "defaultProfileId"] {
            next[key] = data[key].clone();
        }
        *data = next;
    }
    ensure_directories();
    Ok(changed())
}

pub fn set(key: &str, value: Value) -> Value {
    DATA.lock().unwrap()[key] = value;
    changed()
}

pub fn reset(options: &Value) -> Value {
    let base = defaults();
    {
        let mut data = DATA.lock().unwrap();
        let wants = |k: &str| options[k].as_bool().unwrap_or(false);
        if wants("resetAppearance") {
            for key in ["locale", "theme", "fontFamily", "animations", "mascot"] {
                data[key] = base[key].clone();
            }
        }
        for (flag, key) in [("resetJava", "java"), ("resetDownloads", "downloads"), ("resetUpdates", "updates")] {
            if wants(flag) {
                data[key] = base[key].clone();
            }
        }
    }
    changed()
}

pub fn apply_data_root(root: &str) -> Value {
    DATA.lock().unwrap()["dataRoot"] = json!(root);
    ensure_directories();
    changed()
}
