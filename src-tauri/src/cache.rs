//! Small in-memory TTL cache for provider answers.
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

static CACHE: LazyLock<Mutex<HashMap<String, (Instant, Value)>>> = LazyLock::new(Default::default);

pub fn get(key: &str, ttl_secs: u64) -> Option<Value> {
    let cache = CACHE.lock().unwrap();
    let (at, value) = cache.get(key)?;
    (at.elapsed() < Duration::from_secs(ttl_secs)).then(|| value.clone())
}

pub fn put(key: &str, value: &Value) {
    let mut cache = CACHE.lock().unwrap();
    if cache.len() > 500 {
        cache.clear();
    }
    cache.insert(key.to_string(), (Instant::now(), value.clone()));
}

pub fn clear(prefix: &str) {
    CACHE.lock().unwrap().retain(|key, _| !key.starts_with(prefix));
}
