//! Downloads everything a Java instance needs: client, libraries, assets, Java and loader.
use crate::error::{err, AppError, Result};
use crate::{http, java, logger, meta, paths, process, profiles, settings, util};
use futures_util::{StreamExt, TryStreamExt};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::io::{AsyncBufReadExt, BufReader};

const RESOURCES: &str = "https://resources.download.minecraft.net";
const FABRIC: &str = "https://meta.fabricmc.net/v2";
const QUILT: &str = "https://meta.quiltmc.org/v3";
const FORGE: &str = "https://maven.minecraftforge.net";
const NEOFORGE: &str = "https://maven.neoforged.net/releases";
const PARALLEL: usize = 8;

/// (stage, percent) shown in the downloads list.
pub type Report<'a> = dyn Fn(&str, f64) + Send + Sync + 'a;

pub struct FileTask {
    url: String,
    destination: PathBuf,
    sha1: Option<String>,
    size: Option<u64>,
}

/// Mojang rule list for this Windows x64 machine; only custom resolution is enabled.
pub fn allowed(rules: &Value) -> bool {
    let Some(rules) = rules.as_array().filter(|r| !r.is_empty()) else { return true };
    let mut result = false;
    for rule in rules {
        let os = &rule["os"];
        let os_ok = os["name"].as_str().is_none_or(|n| n == "windows")
            && os["arch"].as_str().is_none_or(|a| a == "x64")
            && os["version"].as_str().is_none_or(|v| regex::Regex::new(v).is_ok_and(|r| r.is_match("10.0")));
        let features_ok = rule["features"]
            .as_object()
            .is_none_or(|f| f.iter().all(|(k, v)| v.as_bool() != Some(true) || k == "has_custom_resolution"));
        if os_ok && features_ok {
            result = rule["action"] == "allow";
        }
    }
    result
}

pub fn maven_path(name: &str) -> Result<String> {
    let (coordinates, extension) = name.split_once('@').unwrap_or((name, "jar"));
    let parts: Vec<&str> = coordinates.split(':').collect();
    if parts.len() < 3 || parts.iter().any(|p| p.is_empty() || p.contains(['/', '\\']) || *p == "..") {
        return err("INVALID_LIBRARY", tr!("Coordenada Maven no válida: {name}", "Invalid Maven coordinate: {name}"));
    }
    let classifier = parts.get(3).map(|c| format!("-{c}")).unwrap_or_default();
    Ok(format!("{}/{}/{}/{}-{}{classifier}.{extension}", parts[0].replace('.', "/"), parts[1], parts[2], parts[1], parts[2]))
}

fn libraries_dir() -> PathBuf {
    paths::java_root(&settings::data_root()).join("libraries")
}

fn library_tasks(libraries: &[Value]) -> Result<Vec<FileTask>> {
    let root = libraries_dir();
    let mut tasks = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |url: String, relative: &str, sha1: &Value, size: &Value| -> Result<()> {
        let destination = util::safe_join(&root, relative)?;
        if !url.is_empty() && seen.insert(destination.clone()) {
            tasks.push(FileTask { url, destination, sha1: sha1.as_str().map(str::to_string), size: size.as_u64() });
        }
        Ok(())
    };
    for library in libraries.iter().filter(|l| allowed(&l["rules"])) {
        let artifact = &library["downloads"]["artifact"];
        if let Some(url) = artifact["url"].as_str().filter(|u| !u.is_empty()) {
            let relative = match artifact["path"].as_str() {
                Some(p) => p.to_string(),
                None => maven_path(library["name"].as_str().unwrap_or_default())?,
            };
            add(url.to_string(), &relative, &artifact["sha1"], &artifact["size"])?;
        } else if artifact.is_null() && library["downloads"]["classifiers"].is_null() {
            if let Some(name) = library["name"].as_str() {
                let relative = maven_path(name)?;
                let base = library["url"].as_str().filter(|u| !u.trim().is_empty()).unwrap_or("https://libraries.minecraft.net/");
                add(format!("{}/{relative}", base.trim_end_matches('/')), &relative, &library["sha1"], &library["size"])?;
            }
        }
        if let Some(classifier) = library["natives"]["windows"].as_str() {
            let native = &library["downloads"]["classifiers"][classifier.replace("${arch}", "64")];
            if let (Some(url), Some(path)) = (native["url"].as_str(), native["path"].as_str()) {
                add(url.to_string(), path, &native["sha1"], &native["size"])?;
            }
        }
    }
    Ok(tasks)
}

async fn download_all(tasks: Vec<FileTask>, stage: &str, span: (f64, f64), report: &Report<'_>) -> Result<()> {
    let missing: Vec<FileTask> = tasks
        .into_iter()
        .filter(|t| !std::fs::metadata(&t.destination).is_ok_and(|m| m.is_file() && t.size.is_none_or(|s| s == m.len())))
        .collect();
    let total = missing.len();
    if total == 0 {
        report(stage, span.1);
        return Ok(());
    }
    let done = AtomicUsize::new(0);
    futures_util::stream::iter(missing)
        .map(|task| {
            let done = &done;
            async move {
                let hashes = http::Hashes::sha1(task.sha1.as_deref());
                let mut result = http::download(&task.url, &task.destination, &hashes, None, |_, _| {}).await;
                if result.is_err() {
                    result = http::download(&task.url, &task.destination, &hashes, None, |_, _| {}).await;
                }
                result?;
                let n = done.fetch_add(1, Ordering::Relaxed) + 1;
                report(&format!("{stage} · {n}/{total}"), span.0 + (span.1 - span.0) * n as f64 / total as f64);
                Ok::<_, AppError>(())
            }
        })
        .buffer_unordered(PARALLEL)
        .try_collect::<Vec<()>>()
        .await?;
    Ok(())
}

async fn base_version(id: &str, report: &Report<'_>) -> Result<Value> {
    report("manifest", 0.0);
    if meta::local(id).is_none() {
        let entry = meta::find(id).await?;
        http::download(
            entry["url"].as_str().unwrap_or_default(),
            &meta::json_path(id),
            &http::Hashes::sha1(entry["sha1"].as_str()),
            None,
            |_, _| {},
        )
        .await?;
    }
    let value = meta::local(id).ok_or_else(|| AppError::new("VERSION_INVALID", tr!("No se pudieron leer los datos de Minecraft {id}.", "Could not read the metadata for Minecraft {id}.")))?;
    let client = &value["downloads"]["client"];
    if let Some(url) = client["url"].as_str() {
        let jar = meta::jar_path(id);
        let size = client["size"].as_u64().unwrap_or(0);
        if !std::fs::metadata(&jar).is_ok_and(|m| size == 0 || m.len() == size) {
            http::download(url, &jar, &http::Hashes::sha1(client["sha1"].as_str()), None, |received, total| {
                if total > 0 {
                    report("client", 4.0 + 6.0 * received as f64 / total as f64);
                }
            })
            .await?;
        }
    }
    report("client", 10.0);
    Ok(value)
}

async fn assets(version: &Value, report: &Report<'_>) -> Result<()> {
    let reference = &version["assetIndex"];
    let Some(id) = reference["id"].as_str() else { return Ok(()) };
    meta::check_id(id)?;
    let root = paths::java_root(&settings::data_root()).join("assets");
    let index_path = root.join("indexes").join(format!("{id}.json"));
    let size = reference["size"].as_u64().unwrap_or(0);
    if !std::fs::metadata(&index_path).is_ok_and(|m| size == 0 || m.len() == size) {
        report("assets", 30.0);
        let url = reference["url"].as_str().unwrap_or_default();
        http::download(url, &index_path, &http::Hashes::sha1(reference["sha1"].as_str()), None, |_, _| {}).await?;
    }
    let index: Value = util::read_json(&index_path);
    let Some(objects) = index["objects"].as_object() else {
        return err("ASSET_INDEX_INVALID", tr!("No se pudo leer el índice de recursos.", "The asset index could not be read."));
    };
    let tasks = objects
        .values()
        .filter_map(|object| {
            let hash = object["hash"].as_str().filter(|h| h.len() == 40 && h.chars().all(|c| c.is_ascii_hexdigit()))?;
            Some(FileTask {
                url: format!("{RESOURCES}/{}/{hash}", &hash[..2]),
                destination: root.join("objects").join(&hash[..2]).join(hash),
                sha1: Some(hash.to_string()),
                size: object["size"].as_u64(),
            })
        })
        .collect();
    download_all(tasks, "assets", (31.0, 80.0), report).await
}

async fn runtime(required: i64, custom: Option<&str>, report: &Report<'_>) -> Result<Value> {
    report(&format!("java · Java {required}"), 80.0);
    match java::resolve(required, custom).await {
        Err(e) if custom.is_none() && e.code == "JAVA_MISSING" => {
            java::install(required, |stage, received, total| {
                let ratio = match stage {
                    "download" if total > 0 => 0.82 * received as f64 / total as f64,
                    "extract" => 0.85,
                    "verify" => 0.96,
                    _ => 0.0,
                };
                report(&format!("java · Java {required}"), 80.0 + 10.0 * ratio);
            })
            .await
        }
        other => other,
    }
}

async fn run_installer(java_path: &str, installer: &Path, report: &Report<'_>) -> Result<()> {
    let target = paths::java_root(&settings::data_root());
    let launcher_profiles = target.join("launcher_profiles.json");
    if !launcher_profiles.exists() {
        util::write_json(&launcher_profiles, &json!({ "profiles": {}, "settings": { "enableSnapshots": false, "enableAdvanced": false }, "version": 3 }))?;
    }
    let mut child = process::command(java_path.replace("javaw.exe", "java.exe"))
        .arg("-jar")
        .arg(installer)
        .arg("--installClient")
        .arg(&target)
        .current_dir(&target)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| AppError::new("LOADER_INSTALL_FAILED", tr!("No se pudo ejecutar el instalador del loader: {e}", "The loader installer could not run: {e}")))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let drain = async {
        let errors = async {
            if let Some(stderr) = stderr {
                let mut lines = BufReader::new(stderr).lines();
                while matches!(lines.next_line().await, Ok(Some(_))) {}
            }
        };
        let output = async {
            if let Some(stdout) = stdout {
                let mut lines = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    report(&format!("loader · {}", line.trim().chars().take(160).collect::<String>()), 93.0);
                }
            }
        };
        tokio::join!(errors, output);
        child.wait().await
    };
    let status = tokio::time::timeout(std::time::Duration::from_secs(20 * 60), drain)
        .await
        .map_err(|_| AppError::new("LOADER_INSTALL_TIMEOUT", tr!("El instalador del loader tardó demasiado y se detuvo.", "The loader installer took too long and was stopped.")))??;
    if status.success() {
        Ok(())
    } else {
        err("LOADER_INSTALL_FAILED", tr!("El instalador del loader terminó con el código {}.", "The loader installer exited with code {}.", status.code().unwrap_or(-1)))
    }
}

fn installed_loader(base: &str, kind: &str, expected: &str) -> Option<String> {
    let mut best: Option<(i32, String)> = None;
    for id in meta::installed_ids() {
        let Some(version) = meta::local(&id) else { continue };
        let lower = id.to_lowercase();
        let main = version["mainClass"].as_str().unwrap_or_default().to_lowercase();
        let neoforge = lower.contains("neoforge") || main.contains("neoforged");
        let forge = !neoforge && (lower.contains("forge") || main.contains("minecraftforge"));
        if (kind == "forge" && !forge) || (kind == "neoforge" && !neoforge) {
            continue;
        }
        let inherits = version["inheritsFrom"].as_str().unwrap_or_default();
        if !(inherits == base || lower.contains(&base.to_lowercase()) || version["clientVersion"] == base) {
            continue;
        }
        let mut score = if inherits == base { 4 } else { 0 };
        if lower.contains(&expected.to_lowercase()) || version.to_string().contains(expected) {
            score += 10;
        } else {
            continue;
        }
        if lower.starts_with(&base.to_lowercase()) {
            score += 2;
        }
        if best.as_ref().is_none_or(|(s, b)| score > *s || (score == *s && meta::compare_desc(&id, b).is_lt())) {
            best = Some((score, id));
        }
    }
    best.map(|b| b.1)
}

async fn loader(data: &Value, java_path: &str, report: &Report<'_>) -> Result<String> {
    let version = data["versionId"].as_str().unwrap_or_default();
    let kind = data["loader"].as_str().unwrap_or("vanilla");
    let label = match kind {
        "fabric" => "Fabric",
        "forge" => "Forge",
        "neoforge" => "NeoForge",
        "quilt" => "Quilt",
        _ => return Ok(version.to_string()),
    };
    let Some(expected) = data["loaderVersion"].as_str().filter(|v| meta::check_id(v).is_ok()) else {
        return err("LOADER_VERSION_REQUIRED", tr!("Elige una versión de {label} para esta instancia.", "Choose a {label} version for this profile."));
    };
    if let Some(resolved) = data["resolvedVersionId"].as_str().filter(|r| meta::local(r).is_some()) {
        return Ok(resolved.to_string());
    }
    report(&format!("loader · {label} {expected}"), 90.0);
    if kind == "fabric" || kind == "quilt" {
        let base = if kind == "fabric" { FABRIC } else { QUILT };
        let json = http::json(&format!("{base}/versions/loader/{version}/{expected}/profile/json"), &[], None, 30).await?;
        let Some((id, libraries)) = json["id"].as_str().zip(json["libraries"].as_array()) else {
            return err("LOADER_METADATA_INVALID", tr!("{label} devolvió datos de loader no válidos.", "{label} returned invalid loader metadata."));
        };
        meta::check_id(id)?;
        util::write_json(&meta::json_path(id), &json)?;
        download_all(library_tasks(libraries)?, "loader", (91.0, 96.0), report).await?;
        return Ok(id.to_string());
    }
    if let Some(found) = installed_loader(version, kind, expected) {
        return Ok(found);
    }
    let (url, name) = if kind == "forge" {
        let full = if expected.starts_with(&format!("{version}-")) { expected.to_string() } else { format!("{version}-{expected}") };
        let name = format!("forge-{full}-installer.jar");
        (format!("{FORGE}/net/minecraftforge/forge/{full}/{name}"), name)
    } else {
        let name = format!("neoforge-{expected}-installer.jar");
        (format!("{NEOFORGE}/net/neoforged/neoforge/{expected}/{name}"), name)
    };
    let installer = paths::cache_root(&settings::data_root()).join("installers").join(name);
    if !installer.exists() {
        http::download(&url, &installer, &Default::default(), None, |_, _| {}).await?;
    }
    run_installer(java_path, &installer, report).await?;
    let Some(installed) = installed_loader(version, kind, expected) else {
        return err("LOADER_INSTALL_FAILED", tr!("{label} terminó pero no se encontró la versión correspondiente.", "{label} finished but no matching version was found."));
    };
    if let Some(libraries) = meta::local(&installed).and_then(|v| v["libraries"].as_array().cloned()) {
        download_all(library_tasks(&libraries)?, "loader", (95.0, 97.0), report).await?;
    }
    Ok(installed)
}

static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub async fn prepare(id: &str, report: &Report<'_>) -> Result<Value> {
    let profile = profiles::get(id)?;
    if profile["edition"] != "java" || !profile["java"].is_object() {
        return err("NOT_JAVA_PROFILE", tr!("Esta instancia no es de Minecraft: Java Edition.", "This profile is not a Minecraft: Java Edition profile."));
    }
    // Two installs writing the same files would corrupt each other.
    let _guard = LOCK.lock().await;
    let data = profile["java"].clone();
    let version_id = data["versionId"].as_str().unwrap_or_default().to_string();
    meta::check_id(&version_id)?;
    let base = base_version(&version_id, report).await?;
    let libraries = base["libraries"].as_array().cloned().unwrap_or_default();
    download_all(library_tasks(&libraries)?, "libraries", (10.0, 30.0), report).await?;
    assets(&base, report).await?;
    let required = base["javaVersion"]["majorVersion"].as_i64().unwrap_or(8);
    let runtime = runtime(required, data["javaPath"].as_str(), report).await?;
    let resolved = loader(&data, runtime["path"].as_str().unwrap_or_default(), report).await?;
    report("verify", 98.0);
    if data["resolvedVersionId"] != resolved.as_str() {
        profiles::update(id, &json!({ "java": { "resolvedVersionId": resolved } }))?;
    }
    let state = status(id).await?;
    report("ready", 100.0);
    logger::info(&format!("Profile prepared {id} {resolved}"));
    Ok(state)
}

/// What is already installed for an instance.
pub async fn status(id: &str) -> Result<Value> {
    let profile = profiles::get(id)?;
    let blank = |edition: &str, missing: &str| {
        json!({ "edition": edition, "baseVersionInstalled": false, "loaderInstalled": false, "assetsReady": false,
            "javaReady": false, "ready": false, "missing": [missing], "runtimePath": null, "resolvedVersionId": null })
    };
    if profile["edition"] == "bedrock" {
        return Ok(blank("bedrock", "bedrock_not_checked"));
    }
    let data = &profile["java"];
    let Some(version) = data["versionId"].as_str() else { return Ok(blank("java", "missing_profile_config")) };
    let vanilla = data["loader"] == "vanilla";
    let base = meta::json_path(version).exists() && meta::jar_path(version).exists();
    let resolved = data["resolvedVersionId"].as_str().or(vanilla.then_some(version)).map(str::to_string);
    let loader_ok = resolved.as_ref().is_some_and(|r| meta::json_path(r).exists());
    let (mut assets_ready, mut runtime) = (false, None);
    if let Ok(value) = meta::version_json(version).await {
        let root = paths::java_root(&settings::data_root());
        assets_ready = value["assetIndex"]["id"].as_str().is_some_and(|a| root.join("assets").join("indexes").join(format!("{a}.json")).exists());
        let required = value["javaVersion"]["majorVersion"].as_i64().unwrap_or(8);
        let environment = java::environment().await;
        runtime = java::pick(&environment, required);
    }
    let java_ready = runtime.is_some();
    let mut missing = Vec::new();
    if !base {
        missing.push("base_version");
    }
    if !vanilla && !loader_ok {
        missing.push("loader");
    }
    if !assets_ready {
        missing.push("assets");
    }
    if !java_ready {
        missing.push("java");
    }
    Ok(json!({
        "edition": "java", "baseVersionInstalled": base, "loaderInstalled": vanilla || loader_ok,
        "assetsReady": assets_ready, "javaReady": java_ready, "ready": missing.is_empty(), "missing": missing,
        "runtimePath": runtime.map(|r| r["path"].clone()), "resolvedVersionId": resolved
    }))
}

async fn maven_versions(url: &str) -> Result<Vec<String>> {
    let bytes = http::get_bytes(url, 8 * 1024 * 1024).await?;
    let xml = String::from_utf8_lossy(&bytes);
    Ok(xml.split("<version>").skip(1).filter_map(|p| p.split_once("</version>").map(|(v, _)| v.trim().to_string())).collect())
}

fn neoforge_prefix(minecraft: &str) -> &str {
    minecraft.strip_prefix("1.").unwrap_or(minecraft)
}

pub async fn loader_versions(kind: &str, minecraft: &str) -> Result<Vec<Value>> {
    meta::check_id(minecraft)?;
    let stable = |v: &str| {
        let l = v.to_lowercase();
        !["beta", "alpha", "pre", "rc"].iter().any(|w| l.contains(w))
    };
    let entry = |version: &str, label: Option<String>, stable: bool| {
        json!({ "kind": kind, "version": version, "label": label, "stable": stable, "minecraftVersion": minecraft })
    };
    let mut items: Vec<Value> = match kind {
        "fabric" | "quilt" => {
            let (base, label) = if kind == "fabric" { (FABRIC, "Fabric") } else { (QUILT, "Quilt") };
            let list = http::get_json(&format!("{base}/versions/loader/{minecraft}")).await?;
            list.as_array()
                .into_iter()
                .flatten()
                .filter_map(|e| {
                    let v = e["loader"]["version"].as_str()?;
                    Some(entry(v, Some(format!("{label} {v}")), e["loader"]["stable"].as_bool().unwrap_or_else(|| stable(v))))
                })
                .collect()
        }
        "forge" => {
            let versions = maven_versions(&format!("{FORGE}/net/minecraftforge/forge/maven-metadata.xml")).await?;
            let promos = http::get_json("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json").await.unwrap_or_default();
            let prefix = format!("{minecraft}-");
            versions
                .iter()
                .filter_map(|full| full.strip_prefix(&prefix))
                .map(|v| {
                    let is = |k: &str| promos["promos"][format!("{minecraft}-{k}")] == v;
                    let label = if is("recommended") { Some("Recommended".to_string()) } else if is("latest") { Some("Latest".to_string()) } else { None };
                    entry(v, label, !v.to_lowercase().contains("beta") && !v.to_lowercase().contains("alpha"))
                })
                .collect()
        }
        "neoforge" => {
            let prefix = neoforge_prefix(minecraft);
            maven_versions(&format!("{NEOFORGE}/net/neoforged/neoforge/maven-metadata.xml"))
                .await?
                .iter()
                .filter(|v| *v == prefix || v.starts_with(&format!("{prefix}.")))
                .map(|v| entry(v, Some(format!("NeoForge {v}")), !v.contains("beta") && !v.contains("alpha")))
                .collect()
        }
        _ => Vec::new(),
    };
    items.sort_by(|a, b| meta::compare_desc(a["version"].as_str().unwrap_or(""), b["version"].as_str().unwrap_or("")));
    items.truncate(120);
    Ok(items)
}

/// Minecraft versions that have at least one build of the loader.
pub async fn loader_games(kind: &str) -> Result<Vec<String>> {
    let mut items: Vec<String> = match kind {
        "fabric" | "quilt" => {
            let base = if kind == "fabric" { FABRIC } else { QUILT };
            let list = http::get_json(&format!("{base}/versions/game")).await?;
            list.as_array().into_iter().flatten().filter_map(|e| e["version"].as_str().map(str::to_string)).collect()
        }
        "forge" | "neoforge" => {
            let url = if kind == "forge" {
                format!("{FORGE}/net/minecraftforge/forge/maven-metadata.xml")
            } else {
                format!("{NEOFORGE}/net/neoforged/neoforge/maven-metadata.xml")
            };
            let builds = maven_versions(&url).await?;
            let manifest = meta::manifest(false).await?;
            manifest["versions"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|v| v["id"].as_str())
                .filter(|id| {
                    let (prefix, separator) = if kind == "forge" { (*id, '-') } else { (neoforge_prefix(id), '.') };
                    let dashed = format!("{prefix}{separator}");
                    builds.iter().any(|b| b == prefix || b.starts_with(&dashed))
                })
                .map(str::to_string)
                .collect()
        }
        _ => Vec::new(),
    };
    let mut seen = HashSet::new();
    items.retain(|v| seen.insert(v.clone()));
    Ok(items)
}
