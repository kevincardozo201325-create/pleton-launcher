//! Java detection and Eclipse Temurin downloads.
use crate::error::{err, AppError, Result};
use crate::{archive, http, logger, paths, process, settings, util};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Instant;

static CACHE: Mutex<Option<(Instant, Value)>> = Mutex::new(None);

pub fn invalidate() {
    *CACHE.lock().unwrap() = None;
}

/// (version, major) reported by `java -version`.
async fn probe(java: &Path) -> Option<(String, i64)> {
    let console = java.with_file_name("java.exe");
    let target = if console.exists() { console } else { java.to_path_buf() };
    let (_, stdout, stderr) = process::capture(target, &["-version"], 8).await?;
    let text = format!("{stderr}\n{stdout}");
    let version = text.split("version \"").nth(1)?.split('"').next()?.to_string();
    let mut parts = version.split(['.', '-', '+', '_']);
    let mut major = parts.next()?.parse().ok()?;
    if major == 1 {
        major = parts.next()?.parse().ok()?;
    }
    Some((version, major))
}

fn looks_like_java(name: &str) -> bool {
    let lower = name.to_lowercase();
    ["jdk", "jre", "runtime", "temurin", "zulu", "corretto", "java"].iter().any(|w| lower.contains(w))
}

fn find_java_in(directory: &Path, depth: u32, any_name: bool, out: &mut Vec<PathBuf>) {
    for exe in ["javaw.exe", "java.exe"] {
        let candidate = directory.join("bin").join(exe);
        if candidate.exists() {
            out.push(candidate);
            break;
        }
    }
    if depth == 0 {
        return;
    }
    for (name, dir) in util::entries(directory) {
        if dir && (any_name || looks_like_java(&name)) {
            find_java_in(&directory.join(name), depth - 1, any_name, out);
        }
    }
}

fn vendor(path: &Path) -> &'static str {
    let lower = path.to_string_lossy().to_lowercase();
    for (needle, name) in [
        ("adoptium", "Eclipse Temurin"), ("temurin", "Eclipse Temurin"), ("microsoft", "Microsoft"), ("zulu", "Azul Zulu"),
        ("corretto", "Amazon Corretto"), ("amazon", "Amazon Corretto"), ("bellsoft", "BellSoft Liberica"), ("java", "Oracle / OpenJDK"),
    ] {
        if lower.contains(needle) {
            return name;
        }
    }
    "Java"
}

fn env_path(name: &str) -> PathBuf {
    std::env::var_os(name).map(PathBuf::from).unwrap_or_default()
}

async fn system_candidates() -> Vec<PathBuf> {
    let mut found = Vec::new();
    if let Some(home) = std::env::var_os("JAVA_HOME") {
        found.push(PathBuf::from(home).join("bin").join("javaw.exe"));
    }
    if let Some((_, stdout, _)) = process::capture("where.exe", &["java"], 5).await {
        found.extend(stdout.lines().map(str::trim).filter(|l| l.ends_with("java.exe")).map(|l| PathBuf::from(l).with_file_name("javaw.exe")));
    }
    let program_files = Path::new("C:\\Program Files");
    let local = env_path("LOCALAPPDATA");
    let mut bases: Vec<PathBuf> = ["Java", "Eclipse Adoptium", "Microsoft", "Zulu", "BellSoft", "Amazon Corretto"].iter().map(|n| program_files.join(n)).collect();
    bases.push(local.join("Programs").join("Eclipse Adoptium"));
    bases.push(local.join("Programs").join("Microsoft"));
    for base in bases {
        for (name, dir) in util::entries(&base) {
            if dir && looks_like_java(&name) {
                find_java_in(&base.join(name), 1, false, &mut found);
            }
        }
    }
    let store = local.join("Packages").join("Microsoft.4297127D64EC6_8wekyb3d8bbwe").join("LocalCache").join("Local");
    for base in [store.join("runtime"), store.join("java")] {
        for (name, dir) in util::entries(&base) {
            if dir {
                find_java_in(&base.join(name), 4, true, &mut found);
            }
        }
    }
    found.retain(|p| p.exists());
    found
}

fn manifest_path() -> PathBuf {
    paths::runtimes_root(&settings::data_root()).join("managed.json")
}

fn managed_runtimes() -> Vec<(i64, PathBuf, String)> {
    let root = paths::runtimes_root(&settings::data_root());
    let manifest: Value = util::read_json(&manifest_path());
    let mut result: Vec<(i64, PathBuf, String)> = manifest["runtimes"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, e)| {
            let path = PathBuf::from(e["path"].as_str()?);
            path.exists().then(|| (e["major"].as_i64().unwrap_or(0), path, e["version"].as_str().unwrap_or_default().to_string()))
        })
        .collect();
    for (name, dir) in util::entries(&root) {
        let Some(major) = name.strip_prefix("temurin-").and_then(|m| m.parse::<i64>().ok()).filter(|_| dir) else { continue };
        let mut found = Vec::new();
        find_java_in(&root.join(&name), 3, false, &mut found);
        for path in found {
            if !result.iter().any(|r| r.1 == path) {
                result.push((major, path, format!("Java {major}")));
            }
        }
    }
    result
}

fn runtime(major: i64, path: &Path, version: &str, vendor: &str, source: &str) -> Value {
    json!({ "major": major, "path": path, "version": version, "vendor": vendor, "source": source })
}

pub async fn environment() -> Value {
    if let Some((at, value)) = CACHE.lock().unwrap().as_ref() {
        if at.elapsed().as_secs() < 60 {
            return value.clone();
        }
    }
    let managed = managed_runtimes();
    let mut runtimes: Vec<Value> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    let key = |p: &Path| p.to_string_lossy().to_lowercase();
    if let Some(custom) = settings::str_at("/java/defaultJavaPath").map(PathBuf::from).filter(|p| p.exists()) {
        if let Some((version, major)) = probe(&custom).await {
            seen.push(key(&custom));
            runtimes.push(runtime(major, &custom, &version, "Custom", "custom"));
        }
    }
    for (major, path, version) in &managed {
        let (version, major) = probe(path).await.unwrap_or((version.clone(), *major));
        if !seen.contains(&key(path)) {
            seen.push(key(path));
            runtimes.push(runtime(major, path, &version, "Eclipse Temurin", "managed"));
        }
    }
    let mut system = Vec::new();
    for path in system_candidates().await {
        if seen.contains(&key(&path)) {
            continue;
        }
        seen.push(key(&path));
        if let Some((version, major)) = probe(&path).await {
            system.push(runtime(major, &path, &version, vendor(&path), "system"));
        }
    }
    system.sort_by_key(|r| -r["major"].as_i64().unwrap_or(0));
    runtimes.extend(system);
    let total = sysinfo::System::new()
        .map(|mut machine| {
            machine.refresh_memory();
            (machine.total_memory() / (1024 * 1024)) as i64
        })
        .unwrap_or(8192);
    let value = json!({
        "detected": !runtimes.is_empty(),
        "runtimes": runtimes,
        "managedRuntimes": managed.iter().map(|(major, path, version)| json!({ "major": major, "path": path, "version": version })).collect::<Vec<_>>(),
        "totalMemoryMb": total,
        "recommendedMemoryMb": ((total / 2 / 512) * 512).clamp(2048, 8192)
    });
    *CACHE.lock().unwrap() = Some((Instant::now(), value.clone()));
    value
}

/// The runtime used for `required`: exact first (managed preferred), then a close newer one.
pub fn pick(environment: &Value, required: i64) -> Option<Value> {
    let all: Vec<Value> = environment["runtimes"].as_array().cloned().unwrap_or_default();
    let major = |r: &Value| r["major"].as_i64().unwrap_or(0);
    all.iter()
        .find(|r| r["source"] == "managed" && major(r) == required)
        .or_else(|| all.iter().find(|r| major(r) == required))
        .cloned()
        .or_else(|| all.iter().filter(|r| (required..=required + 6).contains(&major(r))).min_by_key(|r| major(r)).cloned())
}

pub async fn resolve(required: i64, custom: Option<&str>) -> Result<Value> {
    if let Some(custom) = custom.map(PathBuf::from).filter(|p| p.exists()) {
        let Some((version, major)) = probe(&custom).await else {
            return err("JAVA_INVALID", tr!("No se pudo ejecutar el Java seleccionado: {}", "The selected Java executable could not be started: {}", custom.display()));
        };
        if major < required {
            return err("JAVA_TOO_OLD", tr!("Esta versión de Minecraft necesita Java {required} o más nuevo, pero el Java seleccionado es {version}.", "This Minecraft version needs Java {required} or newer, but the selected Java is {version}."));
        }
        return Ok(runtime(major, &custom, &version, "Custom", "custom"));
    }
    pick(&environment().await, required).ok_or_else(|| {
        AppError::new("JAVA_MISSING", tr!("Se necesita Java {required} y no se encontró. Descarga un Java compatible desde Ajustes → Java.", "Java {required} is required but was not found. Download a compatible Java runtime from Settings → Java."))
    })
}

fn supported_major(required: i64) -> i64 {
    match required {
        ..=8 => 8,
        9..=15 => 11,
        16..=19 => 17,
        20..=24 => 21,
        _ => 25,
    }
}

/// `progress` receives (stage, received bytes, total bytes).
pub async fn install(required: i64, progress: impl Fn(&str, u64, u64)) -> Result<Value> {
    let major = supported_major(required);
    if let Some((_, path, _)) = managed_runtimes().into_iter().find(|r| r.0 == major) {
        if let Some((version, found)) = probe(&path).await {
            return Ok(runtime(found, &path, &version, "Eclipse Temurin", "managed"));
        }
    }
    let assets = http::json(
        &format!("https://api.adoptium.net/v3/assets/latest/{major}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse"),
        &[], None, 30,
    )
    .await?;
    let package = &assets[0]["binary"]["package"];
    let Some(link) = package["link"].as_str() else {
        return err("JAVA_UNAVAILABLE", tr!("No hay un Eclipse Temurin JRE {major} para Windows x64.", "No Eclipse Temurin JRE {major} build is available for Windows x64."));
    };
    let root = settings::data_root();
    let runtimes = paths::runtimes_root(&root);
    let zip = paths::cache_root(&root).join("java").join(util::safe_file_name(package["name"].as_str().unwrap_or(""), "temurin.zip"));
    let hashes = http::Hashes { sha256: package["checksum"].as_str().map(str::to_string), ..Default::default() };
    logger::info(&format!("Downloading Java {major}"));
    http::download(link, &zip, &hashes, None, |received, total| progress("download", received, total)).await?;
    progress("extract", 0, 0);
    let temp = runtimes.join(format!("extract-{major}-{}", util::now_ms()));
    let result: Result<PathBuf> = async {
        let (zip, temp) = (zip.clone(), temp.clone());
        let target = runtimes.join(format!("temurin-{major}"));
        tokio::task::spawn_blocking(move || {
            archive::extract(&zip, &temp)?;
            let mut found = Vec::new();
            find_java_in(&temp, 4, true, &mut found);
            let java = found.first().ok_or_else(|| AppError::new("JAVA_EXTRACT", tr!("El Java descargado no trae el ejecutable de Java.", "The downloaded Java runtime did not contain a java executable.")))?;
            let jre = java.parent().and_then(Path::parent).ok_or_else(|| AppError::new("JAVA_EXTRACT", tr!("No se pudo extraer Java.", "Java runtime extraction failed.")))?;
            util::remove_path(&target)?;
            if std::fs::rename(jre, &target).is_err() {
                util::copy_dir(jre, &target, true)?;
            }
            let mut found = Vec::new();
            find_java_in(&target, 3, true, &mut found);
            found.into_iter().next().ok_or_else(|| AppError::new("JAVA_EXTRACT", tr!("No se pudo extraer Java.", "Java runtime extraction failed.")))
        })
        .await
        .map_err(|e| AppError::new("JAVA_EXTRACT", e.to_string()))?
    }
    .await;
    let _ = util::remove_path(&temp);
    let _ = std::fs::remove_file(&zip);
    let java = result?;
    let (version, found) = probe(&java).await.unwrap_or((format!("Java {major}"), major));
    let mut manifest: Value = util::read_json_opt(&manifest_path()).unwrap_or_else(|| json!({ "version": 1, "runtimes": {} }));
    manifest["runtimes"][major.to_string()] = json!({ "major": major, "path": java, "version": version });
    util::write_json(&manifest_path(), &manifest)?;
    progress("verify", 0, 0);
    invalidate();
    Ok(runtime(found, &java, &version, "Eclipse Temurin", "managed"))
}
