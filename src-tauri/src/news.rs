//! Official Minecraft news feed.
use crate::{http, logger};
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::Instant;

const URL: &str = "https://launchercontent.mojang.com/v2/news.json";
const BASE: &str = "https://launchercontent.mojang.com";
static CACHE: Mutex<Option<(Instant, Vec<Value>)>> = Mutex::new(None);

fn item(entry: &Value) -> Option<Value> {
    let category = entry["category"].as_str().unwrap_or_default().to_lowercase();
    let tags: Vec<&str> = entry["newsType"].as_array().map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    let has = |tag: &str, words: &[&str]| words.iter().any(|w| tag.to_lowercase().contains(w));
    if !category.contains("minecraft")
        || ["dungeons", "legends", "movie"].iter().any(|w| category.contains(w))
        || !(tags.is_empty() || tags.iter().any(|t| has(t, &["java", "bedrock", "news page"])))
    {
        return None;
    }
    let image = entry["newsPageImage"]["url"].as_str().or(entry["playPageImage"]["url"].as_str());
    Some(json!({
        "id": entry["id"], "title": entry["title"], "category": entry["category"],
        "date": entry["date"], "text": entry["text"],
        "imageUrl": image.map(|i| if i.starts_with("http") { i.to_string() } else { format!("{BASE}{i}") }),
        "link": entry["readMoreLink"].as_str(),
        "editionTags": tags.iter().filter(|t| has(t, &["java", "bedrock"])).collect::<Vec<_>>()
    }))
}

pub async fn list(force: bool) -> Vec<Value> {
    let cached = CACHE.lock().unwrap().clone();
    if let Some((at, items)) = &cached {
        if !force && at.elapsed().as_secs() < 600 {
            return items.clone();
        }
    }
    match http::json(URL, &[], None, 20).await {
        Ok(response) => {
            let items: Vec<Value> = response["entries"].as_array().map(|a| a.iter().filter_map(item).take(14).collect()).unwrap_or_default();
            *CACHE.lock().unwrap() = Some((Instant::now(), items.clone()));
            items
        }
        Err(e) => {
            logger::warn(&format!("Could not load Minecraft news: {e}"));
            cached.map(|c| c.1).unwrap_or_default()
        }
    }
}
