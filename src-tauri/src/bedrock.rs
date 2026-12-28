//! Minecraft: Bedrock Edition from the Microsoft Store. Only the user's com.mojang data is touched,
//! never the protected app package.
use crate::error::{err, AppError, Result};
use crate::{archive, events, logger, process, settings, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const STORE_PRODUCT_ID: &str = "9NBLGGH2JHXJ";
const PACKAGE: &str = "Microsoft.MinecraftUWP";
const PROCESS: &str = "Minecraft.Windows";

struct Session {
    started_at: i64,
    pid: Value,
    stopped: bool,
}

static CACHE: Mutex<Option<(Instant, Value)>> = Mutex::new(None);
static SESSION: Mutex<Option<Session>> = Mutex::new(None);

async fn powershell(script: &str) -> Result<String> {
    let command = format!("[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; {script}");
    let args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &command];
    match process::capture("powershell.exe", &args, 25).await {
        Some((true, out, _)) => Ok(out.trim_start_matches('\u{feff}').trim().to_string()),
        Some((false, _, error)) => err("BEDROCK_DETECTION_FAILED", error.trim().to_string()),
        None => err("TIMEOUT", tr!("PowerShell no respondió a tiempo.", "PowerShell did not answer in time.")),
    }
}

async fn detect() -> Result<Value> {
    let script = format!(
        "$app = Get-AppxPackage -Name {PACKAGE} | Select-Object -First 1; \
         $proc = Get-Process -Name {PROCESS} -ErrorAction SilentlyContinue | Select-Object -First 1; \
         [pscustomobject]@{{ app = $app; running = [bool]$proc; pid = $(if ($null -ne $proc) {{ $proc.Id }} else {{ $null }}) }} | ConvertTo-Json -Compress -Depth 4"
    );
    let output = powershell(&script).await?;
    if output.is_empty() {
        return Ok(json!({ "app": null, "running": false, "pid": null }));
    }
    Ok(serde_json::from_str(&output)?)
}

struct Data {
    per_player: bool,
    content: PathBuf,
    worlds: Vec<PathBuf>,
}

/// UWP builds keep everything in the package folder; GDK builds (1.21.120+) keep one world folder per player.
fn locate(family: &str, install: Option<&str>) -> Data {
    let env = |name: &str| PathBuf::from(std::env::var_os(name).unwrap_or_default());
    let users = env("APPDATA").join("Minecraft Bedrock").join("Users");
    let gdk = users.exists() || install.is_some_and(|dir| Path::new(dir).join("MicrosoftGame.Config").exists());
    if !gdk {
        let content = env("LOCALAPPDATA").join("Packages").join(family).join("LocalState").join("games").join("com.mojang");
        return Data { per_player: false, worlds: vec![content.join("minecraftWorlds")], content };
    }
    let worlds = util::entries(&users)
        .into_iter()
        .filter(|(_, dir)| *dir)
        .map(|(name, _)| users.join(name).join("games").join("com.mojang").join("minecraftWorlds"))
        .collect();
    Data { per_player: true, content: users.join("Shared").join("games").join("com.mojang"), worlds }
}

fn manifest(root: &Path) -> Option<Value> {
    let text = std::fs::read_to_string(root.join("manifest.json")).ok()?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

fn directory_size(path: &Path, depth: u8) -> u64 {
    if depth > 16 {
        return 0;
    }
    util::entries(path)
        .into_iter()
        .map(|(name, dir)| {
            let child = path.join(name);
            if dir {
                directory_size(&child, depth + 1)
            } else {
                child.metadata().map(|m| m.len()).unwrap_or(0)
            }
        })
        .sum()
}

fn pack_icon(root: &Path) -> Option<String> {
    for name in ["pack_icon.png", "pack_icon.jpg", "pack_icon.jpeg"] {
        let path = root.join(name);
        if path.metadata().is_ok_and(|m| m.is_file() && m.len() <= 512 * 1024) {
            let mime = if name.ends_with("png") { "image/png" } else { "image/jpeg" };
            return Some(format!("data:{mime};base64,{}", B64.encode(std::fs::read(path).ok()?)));
        }
    }
    None
}

fn scan(base: &Path, kind: &str) -> Vec<Value> {
    let mut out = Vec::new();
    for (name, is_dir) in util::entries(base) {
        if !is_dir {
            continue;
        }
        let direct = base.join(&name);
        let mut candidates = vec![direct.clone()];
        candidates.extend(util::entries(&direct).into_iter().filter(|(_, d)| *d).map(|(n, _)| direct.join(n)));
        for root in candidates {
            let Some(data) = manifest(&root) else { continue };
            let header = &data["header"];
            let folder = root.strip_prefix(base).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_default();
            let version = match &header["version"] {
                Value::Array(parts) => parts.iter().map(Value::to_string).collect::<Vec<_>>().join("."),
                Value::String(s) if !s.is_empty() => s.clone(),
                _ => "1.0.0".into(),
            };
            let installed = root
                .join("manifest.json")
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
            out.push(json!({
                "id": header["uuid"].as_str().unwrap_or(&folder), "name": header["name"].as_str().unwrap_or(&name),
                "description": header["description"].as_str().unwrap_or(""), "version": version,
                "uuid": header["uuid"].as_str().unwrap_or(""), "folder": folder, "type": kind,
                "iconDataUrl": pack_icon(&root), "sizeBytes": directory_size(&root, 0), "installedAt": installed
            }));
        }
    }
    out
}

fn empty_status(error: Option<String>) -> Value {
    let mut status = json!({
        "installed": false, "running": false, "contentReady": false, "contentPath": null,
        "storeProductId": STORE_PRODUCT_ID, "packs": [], "checkedAt": util::now_ms()
    });
    if let Some(error) = error {
        status["error"] = json!(error);
    }
    status
}

pub async fn status(force: bool) -> Value {
    if !force {
        if let Some((at, value)) = CACHE.lock().unwrap().as_ref() {
            if at.elapsed() < Duration::from_secs(20) {
                return value.clone();
            }
        }
    }
    let value = match detect().await {
        Err(e) => empty_status(Some(e.message)),
        Ok(found) => match found["app"]["PackageFamilyName"].as_str() {
            None => empty_status(None),
            Some(family) => {
                let app = &found["app"];
                let data = locate(family, app["InstallLocation"].as_str());
                let ready = data.content.exists();
                let mut packs = scan(&data.content.join("resource_packs"), "resource");
                packs.extend(scan(&data.content.join("behavior_packs"), "behavior"));
                packs.sort_by_key(|p| p["name"].as_str().unwrap_or("").to_lowercase());
                json!({
                    "installed": true, "running": found["running"],
                    "packageName": app["PackageFullName"].as_str().or(app["Name"].as_str()),
                    "version": app["Version"], "packageFamilyName": family, "installLocation": app["InstallLocation"],
                    "contentPath": data.content, "contentReady": ready, "storeProductId": STORE_PRODUCT_ID,
                    "packs": packs, "checkedAt": util::now_ms()
                })
            }
        },
    };
    *CACHE.lock().unwrap() = Some((Instant::now(), value.clone()));
    value
}

fn invalidate() {
    *CACHE.lock().unwrap() = None;
}

pub async fn refresh() {
    events::emit(events::BEDROCK, status(true).await);
}

async fn data() -> Result<Data> {
    let status = status(true).await;
    let Some(family) = status["packageFamilyName"].as_str() else {
        return err("BEDROCK_NOT_INSTALLED", tr!("Minecraft: Bedrock Edition no está instalado desde Microsoft Store.", "Minecraft: Bedrock Edition is not installed from the Microsoft Store."));
    };
    let data = locate(family, status["installLocation"].as_str());
    std::fs::create_dir_all(data.content.join("resource_packs"))?;
    std::fs::create_dir_all(data.content.join("behavior_packs"))?;
    if !data.per_player {
        std::fs::create_dir_all(data.content.join("minecraftWorlds"))?;
    }
    Ok(data)
}

pub async fn world_roots() -> Vec<PathBuf> {
    let status = status(false).await;
    match status["packageFamilyName"].as_str() {
        Some(family) => locate(family, status["installLocation"].as_str()).worlds,
        None => Vec::new(),
    }
}

pub fn open_store() -> Result<()> {
    open::that_detached(format!("ms-windows-store://pdp/?ProductId={STORE_PRODUCT_ID}")).map_err(|e| AppError::new("OPEN_PATH_FAILED", e.to_string()))
}

pub async fn open_content() -> Result<()> {
    open::that_detached(data().await?.content).map_err(|e| AppError::new("OPEN_FOLDER_FAILED", e.to_string()))
}

pub fn running() -> bool {
    SESSION.lock().unwrap().is_some()
}

pub fn game_state() -> Option<Value> {
    SESSION.lock().unwrap().as_ref().map(|s| {
        json!({ "running": true, "edition": "bedrock", "profileId": "bedrock", "profileName": "Minecraft: Bedrock Edition", "startedAt": s.started_at, "pid": s.pid })
    })
}

fn state_value() -> Value {
    game_state().unwrap_or_else(|| json!({ "running": false, "edition": null, "profileId": null, "startedAt": null, "pid": null }))
}

fn finish() {
    let Some(session) = SESSION.lock().unwrap().take() else { return };
    events::emit(events::GAME_STATE, state_value());
    events::emit(events::GAME_EXIT, json!({ "profileId": "bedrock", "edition": "bedrock", "code": null, "crashed": false, "logPath": null }));
    if session.stopped {
        events::toast_key("info", "toast.bedrockClosed", None, Value::Null);
    }
}

async fn watch(started_at: i64) {
    let mut saw_process = false;
    let mut wait = Duration::from_millis(2500);
    loop {
        tokio::time::sleep(wait).await;
        wait = Duration::from_secs(4);
        if SESSION.lock().unwrap().as_ref().map(|s| s.started_at) != Some(started_at) {
            return;
        }
        let Ok(found) = detect().await else { continue };
        if found["running"] == true {
            saw_process = true;
            let changed = match SESSION.lock().unwrap().as_mut() {
                Some(s) if s.pid != found["pid"] => {
                    s.pid = found["pid"].clone();
                    true
                }
                _ => false,
            };
            if changed {
                events::emit(events::GAME_STATE, state_value());
            }
        } else if saw_process {
            return finish();
        } else if util::now_ms() - started_at > 120_000 {
            finish();
            events::toast_key("warning", "toast.bedrockNotStarted", Some("toast.bedrockNotStartedBody"), Value::Null);
            return;
        }
    }
}

/// UWP builds register "App" and GDK builds "Game"; explorer opens Documents on a wrong id, so never guess.
async fn application_id() -> Option<String> {
    let script = format!(
        "$app = Get-AppxPackage -Name '{PACKAGE}' | Select-Object -First 1; $ids = @(); \
         try {{ $ids = @((Get-AppxPackageManifest -Package $app -ErrorAction Stop).Package.Applications.Application | ForEach-Object {{ $_.Id }}) }} catch {{ }}; \
         if ($ids.Count -eq 0) {{ $prefix = $app.PackageFamilyName + '!'; $ids = @(Get-StartApps | Where-Object {{ $_.AppID.StartsWith($prefix) }} | ForEach-Object {{ $_.AppID.Substring($prefix.Length) }}) }}; \
         ConvertTo-Json -Compress -InputObject @($ids)"
    );
    let parsed: Value = serde_json::from_str(&powershell(&script).await.ok()?).ok()?;
    let ids: Vec<&str> = parsed
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .filter(|id| id.starts_with(|c: char| c.is_ascii_alphabetic()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '.'))
        .collect();
    ["Game", "App"].into_iter().find(|w| ids.contains(w)).or(ids.first().copied()).map(str::to_string)
}

pub async fn launch() -> Result<()> {
    if running() {
        return err("GAME_RUNNING", tr!("Minecraft ya está abierto.", "Minecraft is already running."));
    }
    let status = status(true).await;
    let Some(family) = status["packageFamilyName"].as_str() else {
        return err("BEDROCK_NOT_INSTALLED", tr!("No se encontró Minecraft: Bedrock Edition. Instálalo primero desde Microsoft Store.", "Minecraft: Bedrock Edition was not found. Install it from the Microsoft Store first."));
    };
    if status["running"] == true {
        return err("GAME_RUNNING", tr!("Minecraft: Bedrock Edition ya está abierto.", "Minecraft: Bedrock Edition is already running."));
    }
    let Some(app) = application_id().await else {
        return err("BEDROCK_LAUNCH_FAILED", tr!("Windows no indica qué aplicación abrir para Minecraft Bedrock.", "Windows does not list an application to start for Minecraft Bedrock."));
    };
    std::process::Command::new("explorer.exe")
        .arg(format!("shell:appsFolder\\{family}!{app}"))
        .spawn()
        .map_err(|e| AppError::new("BEDROCK_LAUNCH_FAILED", tr!("No se pudo abrir Minecraft Bedrock: {e}", "Could not start Minecraft Bedrock: {e}")))?;
    let started_at = util::now_ms();
    *SESSION.lock().unwrap() = Some(Session { started_at, pid: Value::Null, stopped: false });
    events::emit(events::GAME_STATE, state_value());
    events::toast_key("success", "toast.bedrockStarting", Some("toast.bedrockLicense"), Value::Null);
    logger::info(&format!("Bedrock launch requested: {family}!{app}"));
    tokio::spawn(watch(started_at));
    Ok(())
}

pub async fn stop() {
    match SESSION.lock().unwrap().as_mut() {
        Some(s) => s.stopped = true,
        None => return,
    }
    let _ = process::capture("taskkill", &["/IM", &format!("{PROCESS}.exe"), "/F"], 10).await;
    finish();
}

fn unique(parent: &Path, desired: &str) -> Result<PathBuf> {
    let mut candidate = util::safe_join(parent, desired)?;
    let mut index = 1;
    while candidate.exists() {
        candidate = util::safe_join(parent, &format!("{desired}-{index}"))?;
        index += 1;
    }
    Ok(candidate)
}

fn is_world(dir: &Path) -> bool {
    dir.join("level.dat").is_file() || dir.join("levelname.txt").is_file() || (dir.join("db").is_dir() && dir.join("world_icon.jpeg").is_file())
}

fn install_pack(source: &Path, content: &Path, data: &Value, imported: &mut Vec<String>) -> Result<()> {
    let header = &data["header"];
    let mut targets = Vec::new();
    for module in data["modules"].as_array().into_iter().flatten() {
        let kind = module["type"].as_str().unwrap_or("").to_lowercase();
        if (kind.contains("data") || kind.contains("script")) && !targets.contains(&"behavior_packs") {
            targets.push("behavior_packs");
        }
        if kind.contains("resource") && !targets.contains(&"resource_packs") {
            targets.push("resource_packs");
        }
    }
    if targets.is_empty() {
        targets.push("resource_packs");
    }
    let name = header["name"].as_str().unwrap_or("pack");
    let base = Some(util::slugify(name)).filter(|s| !s.is_empty()).unwrap_or_else(|| "pack".into());
    let suffix: String = header["uuid"].as_str().filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(util::uuid).chars().take(8).collect();
    for folder in targets {
        let parent = content.join(folder);
        std::fs::create_dir_all(&parent)?;
        util::copy_dir(source, &unique(&parent, &format!("{base}_{suffix}"))?, false)?;
        imported.push(name.to_string());
    }
    Ok(())
}

fn zip_world(source: &Path, target: &Path) -> Result<()> {
    fn add(zip: &mut zip::ZipWriter<std::fs::File>, root: &Path, dir: &Path) -> Result<()> {
        for (name, is_dir) in util::entries(dir) {
            let path = dir.join(name);
            if is_dir {
                add(zip, root, &path)?;
                continue;
            }
            let relative = path.strip_prefix(root).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_default();
            let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored).large_file(true);
            zip.start_file(relative, options)?;
            std::io::copy(&mut std::fs::File::open(&path)?, zip)?;
        }
        Ok(())
    }
    let mut zip = zip::ZipWriter::new(std::fs::File::create(target)?);
    add(&mut zip, source, source)?;
    zip.finish()?;
    Ok(())
}

/// Only the game knows which player is signed in, so GDK builds import worlds themselves.
fn hand_world_to_game(source: &Path, name: &str) -> Result<()> {
    let root = settings::data_root().join("bedrock-staging").join("worlds");
    std::fs::create_dir_all(&root)?;
    // The game reads the file later: remove only old ones.
    for (old, _) in util::entries(&root) {
        let path = root.join(old);
        if util::now_ms() - util::modified_ms(&path) > 24 * 3600 * 1000 {
            let _ = util::remove_path(&path);
        }
    }
    let base = Some(util::slugify(name)).filter(|s| !s.is_empty()).unwrap_or_else(|| "world".into());
    let target = unique(&root, &format!("{base}-{}.mcworld", util::now_ms()))?;
    zip_world(source, &target)?;
    open::that_detached(&target).map_err(|e| AppError::new("BEDROCK_WORLD_IMPORT_FAILED", e.to_string()))
}

fn install_world(source: &Path, data: &Data, imported: &mut Vec<String>) -> Result<()> {
    let name = std::fs::read_to_string(source.join("levelname.txt")).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let name = name.unwrap_or_else(|| "world".into());
    if data.per_player {
        hand_world_to_game(source, &name)?;
        imported.push(format!("{name} (termina de importarse en Minecraft)"));
        return Ok(());
    }
    let worlds = data.content.join("minecraftWorlds");
    std::fs::create_dir_all(&worlds)?;
    let base = format!("PLETON_{}", Some(util::slugify(&name)).filter(|s| !s.is_empty()).unwrap_or_else(|| "world".into()));
    util::copy_dir(source, &unique(&worlds, &format!("{base}_{}", util::now_ms()))?, false)?;
    imported.push(name);
    Ok(())
}

fn is_bedrock_archive(path: &Path) -> bool {
    path.extension().is_some_and(|e| ["mcpack", "mcaddon", "mcworld", "zip"].contains(&e.to_string_lossy().to_lowercase().as_str()))
}

fn import_extracted(root: &Path, data: &Data, imported: &mut Vec<String>, depth: u8) -> Result<()> {
    if depth > 4 {
        return Ok(());
    }
    if let Some(found) = manifest(root) {
        return install_pack(root, &data.content, &found, imported);
    }
    if is_world(root) {
        return install_world(root, data, imported);
    }
    for (name, is_dir) in util::entries(root) {
        let full = root.join(&name);
        if is_dir {
            import_extracted(&full, data, imported, depth + 1)?;
        } else if is_bedrock_archive(&full) {
            let nested = root.join(format!("{name}.extract-{}", util::now_ms()));
            if let Err(e) = archive::extract(&full, &nested).map(|_| ()).and_then(|_| import_extracted(&nested, data, imported, depth + 1)) {
                logger::warn(&format!("Could not extract nested Bedrock pack {name}: {e}"));
            }
            let _ = std::fs::remove_dir_all(&nested);
        }
    }
    Ok(())
}

/// Returns how many items were installed and a message for the user.
pub async fn import(paths: &[PathBuf]) -> Result<(usize, String)> {
    if paths.is_empty() {
        return Ok((0, tr!("No se seleccionaron archivos.", "No files were selected.").into()));
    }
    let data = data().await?;
    let staging = settings::data_root().join("bedrock-staging").join(format!("import-{}", util::now_ms()));
    std::fs::create_dir_all(&staging)?;
    let mut imported = Vec::new();
    for path in paths {
        if !is_bedrock_archive(path) || !path.is_file() {
            continue;
        }
        let target = staging.join(util::uuid());
        if let Err(e) = archive::extract(path, &target).map(|_| ()).and_then(|_| import_extracted(&target, &data, &mut imported, 0)) {
            logger::warn(&format!("Bedrock import failed: {e}"));
        }
    }
    let _ = std::fs::remove_dir_all(&staging);
    invalidate();
    if imported.is_empty() {
        return Ok((0, tr!("No se encontraron packs o mundos válidos para Minecraft Bedrock (.mcpack, .mcaddon o .mcworld).", "No valid packs or worlds for Minecraft Bedrock were found (.mcpack, .mcaddon or .mcworld).").into()));
    }
    let preview = imported.iter().take(3).cloned().collect::<Vec<_>>().join(", ");
    let more = if imported.len() > 3 { "…" } else { "" };
    Ok((imported.len(), tr!("{} contenido(s) instalado(s): {preview}{more}", "{} item(s) installed: {preview}{more}", imported.len())))
}

pub async fn delete_pack(folder: &str, kind: &str) -> Result<()> {
    let parent = match kind {
        "resource" => "resource_packs",
        "behavior" => "behavior_packs",
        _ => return err("INVALID_PACK", tr!("Solo se pueden quitar packs de recursos y de comportamiento.", "Only resource and behavior packs can be removed.")),
    };
    let parent = data().await?.content.join(parent);
    let target = util::safe_join(&parent, folder)?;
    if target == parent {
        return err("UNSAFE_PATH", tr!("No se borra nada fuera de la carpeta de contenido de Bedrock.", "Refusing to delete outside the Bedrock content folder."));
    }
    util::remove_path(&target)?;
    invalidate();
    Ok(())
}
