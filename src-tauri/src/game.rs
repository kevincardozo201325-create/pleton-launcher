//! Builds the Java command line, starts Minecraft and follows its output.
use crate::error::{err, AppError, Result};
use crate::{accounts, diagnose, events, install, java, logger, meta, paths, process, profiles, settings, util};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};

const CLIENT_ID: &str = "00000000402b5328";
const BRAND: &str = "1.0.0";

struct Running {
    profile_id: String,
    name: String,
    started_at: i64,
    pid: u32,
    stopped: bool,
}

static CURRENT: Mutex<Option<Running>> = Mutex::new(None);

pub fn state() -> Value {
    match CURRENT.lock().unwrap().as_ref() {
        Some(g) => json!({ "running": true, "edition": "java", "profileId": g.profile_id, "profileName": g.name, "startedAt": g.started_at, "pid": g.pid }),
        None => json!({ "running": false, "edition": null, "profileId": null, "startedAt": null, "pid": null }),
    }
}

pub fn running() -> bool {
    CURRENT.lock().unwrap().is_some()
}

fn split_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote = None;
    for c in input.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => current.push(c),
            None if c == '"' || c == '\'' => quote = Some(c),
            None if c.is_whitespace() => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            None => current.push(c),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

fn fill(template: &str, values: &HashMap<&str, String>) -> String {
    let mut out = String::new();
    let mut rest = template;
    while let Some(start) = rest.find("${") {
        out.push_str(&rest[..start]);
        match rest[start..].find('}') {
            Some(end) => {
                let token = &rest[start..start + end + 1];
                out.push_str(values.get(&token[2..token.len() - 1]).map(String::as_str).unwrap_or(token));
                rest = &rest[start + end + 1..];
            }
            None => {
                rest = &rest[start..];
                break;
            }
        }
    }
    out.push_str(rest);
    out
}

fn arguments(list: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for item in list.as_array().into_iter().flatten() {
        match item {
            Value::String(s) => out.push(s.clone()),
            Value::Object(_) if install::allowed(&item["rules"]) => match &item["value"] {
                Value::String(s) => out.push(s.clone()),
                Value::Array(a) => out.extend(a.iter().filter_map(Value::as_str).map(str::to_string)),
                _ => {}
            },
            _ => {}
        }
    }
    out
}

struct Resolved {
    base: String,
    main_class: String,
    jvm: Vec<String>,
    game: Vec<String>,
    classpath: Vec<PathBuf>,
    natives: Vec<PathBuf>,
    assets: String,
    version_type: String,
}

/// Merges an installed version with the versions it inherits from.
fn resolve(id: &str) -> Result<Resolved> {
    let chain = meta::chain(id)?;
    let libraries_dir = paths::java_root(&settings::data_root()).join("libraries");
    let base = chain.last().and_then(|v| v["id"].as_str()).unwrap_or(id).to_string();
    let mut r = Resolved {
        base, main_class: String::new(), jvm: Vec::new(), game: Vec::new(), classpath: Vec::new(),
        natives: Vec::new(), assets: String::new(), version_type: "release".into(),
    };
    for version in chain.iter().rev() {
        if let Some(main) = version["mainClass"].as_str() {
            r.main_class = main.to_string();
        }
        if let Some(assets) = version["assets"].as_str().or(version["assetIndex"]["id"].as_str()) {
            r.assets = assets.to_string();
        }
        if version["arguments"].is_object() {
            r.game.extend(arguments(&version["arguments"]["game"]));
            r.jvm.extend(arguments(&version["arguments"]["jvm"]));
        } else if let Some(legacy) = version["minecraftArguments"].as_str() {
            r.game = legacy.split_whitespace().map(str::to_string).collect();
        }
    }
    if r.jvm.is_empty() {
        r.jvm = [
            "-XX:HeapDumpPath=MojangTricksIntelDriversForPerformance_javaw.exe_minecraft.exe.heapdump",
            "-Dos.name=Windows 10", "-Dos.version=10.0", "-Djava.library.path=${natives_directory}",
            "-Dminecraft.launcher.brand=${launcher_name}", "-Dminecraft.launcher.version=${launcher_version}",
            "-cp", "${classpath}",
        ]
        .map(str::to_string)
        .to_vec();
    }
    // The child version wins when both list the same artifact.
    let mut seen = HashSet::new();
    for version in &chain {
        for library in version["libraries"].as_array().into_iter().flatten().filter(|l| install::allowed(&l["rules"])) {
            let name = library["name"].as_str().unwrap_or_default();
            if let Some(classifier) = library["natives"]["windows"].as_str() {
                let native = &library["downloads"]["classifiers"][classifier.replace("${arch}", "64")];
                if let Some(path) = native["path"].as_str() {
                    r.natives.push(util::safe_join(&libraries_dir, path)?);
                }
                continue;
            }
            let mut parts = name.split(':');
            let key = format!("{}:{}:{}", parts.next().unwrap_or(""), parts.next().unwrap_or(""), parts.nth(1).unwrap_or(""));
            if !seen.insert(key) {
                continue;
            }
            let relative = match library["downloads"]["artifact"]["path"].as_str() {
                Some(p) => p.to_string(),
                None => install::maven_path(name)?,
            };
            let path = util::safe_join(&libraries_dir, &relative)?;
            if name.contains(":natives-") {
                r.natives.push(path.clone());
            }
            r.classpath.push(path);
        }
    }
    Ok(r)
}

/// Versions up to 1.7 read their sounds and languages by name.
fn link_legacy_assets(assets: &str) {
    if assets != "legacy" && assets != "pre-1.6" {
        return;
    }
    let root = paths::java_root(&settings::data_root()).join("assets");
    let index: Value = util::read_json(&root.join("indexes").join(format!("{assets}.json")));
    let target = root.join("virtual").join(assets);
    for (name, object) in index["objects"].as_object().into_iter().flatten() {
        let Some(hash) = object["hash"].as_str().filter(|h| h.len() == 40) else { continue };
        let Ok(path) = util::safe_join(&target, name) else { continue };
        if !path.exists() {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let source = root.join("objects").join(&hash[..2]).join(hash);
            if std::fs::hard_link(&source, &path).is_err() {
                let _ = std::fs::copy(&source, &path);
            }
        }
    }
}

/// Very old versions expect native DLLs unpacked into a folder.
fn extract_natives(jars: &[PathBuf], target: &Path) {
    for jar in jars {
        let Ok(mut zip) = crate::archive::open(jar) else { continue };
        for name in crate::archive::names(&zip) {
            if name.to_lowercase().ends_with(".dll") && !name.contains(['/', '\\', ':']) {
                if let Some(bytes) = crate::archive::read(&mut zip, &name, 64 * 1024 * 1024) {
                    let _ = std::fs::write(target.join(name), bytes);
                }
            }
        }
    }
}

pub async fn launch(profile_id: &str, report: &install::Report<'_>) -> Result<()> {
    if running() {
        return err("GAME_RUNNING", tr!("Minecraft ya está abierto.", "Minecraft is already running."));
    }
    let prepared = install::prepare(profile_id, report).await?;
    if prepared["ready"] != true {
        let missing: Vec<&str> = prepared["missing"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
        return err("PROFILE_NOT_READY", tr!("La instancia todavía no está lista ({}). Ábrela y vuelve a intentarlo.", "The profile is not ready yet ({}). Open the profile and try again.", missing.join(", ")));
    }
    let profile = profiles::get(profile_id)?;
    let data = &profile["java"];
    let resolved_id = data["resolvedVersionId"].as_str().or(data["versionId"].as_str()).unwrap_or_default().to_string();
    let version = resolve(&resolved_id)?;
    let chain = meta::chain(&resolved_id)?;
    let required = chain.iter().find_map(|v| v["javaVersion"]["majorVersion"].as_i64()).unwrap_or(8);
    let runtime = java::resolve(required, data["javaPath"].as_str()).await?;
    let session = accounts::launch_session().await?;

    let root = settings::data_root();
    let java_root = paths::java_root(&root);
    let instance = paths::profile_dir(&root, profile_id);
    let game_dir = instance.join("game");
    let natives = instance.join("natives");
    for folder in ["java", "jna", "lwjgl", "netty"] {
        std::fs::create_dir_all(natives.join(folder))?;
    }
    std::fs::create_dir_all(&game_dir)?;
    extract_natives(&version.natives, &natives);
    link_legacy_assets(&version.assets);

    let jar = meta::jar_path(&version.base);
    let mut classpath = version.classpath.clone();
    classpath.push(jar.clone());
    let missing: Vec<String> = classpath.iter().filter(|p| !p.exists()).take(4).map(|p| p.file_name().unwrap_or_default().to_string_lossy().into_owned()).collect();
    if !missing.is_empty() {
        return err("INSTALL_INCOMPLETE", tr!("La instalación está incompleta ({}). Prepara la instancia otra vez.", "The installation is incomplete ({}). Prepare the profile again.", missing.join(", ")));
    }
    let text = |p: &Path| p.to_string_lossy().into_owned();
    let assets_root = java_root.join("assets");
    let resolution = &data["resolution"];
    let width = resolution["width"].as_i64().unwrap_or(1280).to_string();
    let height = resolution["height"].as_i64().unwrap_or(720).to_string();
    let values: HashMap<&str, String> = HashMap::from([
        ("natives_directory", text(&natives)),
        ("launcher_name", "PLETON".into()),
        ("launcher_version", BRAND.into()),
        ("game_directory", text(&game_dir)),
        ("classpath", classpath.iter().map(|p| text(p)).collect::<Vec<_>>().join(";")),
        ("library_directory", text(&java_root.join("libraries"))),
        ("classpath_separator", ";".into()),
        ("version_name", version.base.clone()),
        ("version_type", version.version_type.clone()),
        ("assets_root", text(&assets_root)),
        ("game_assets", text(&assets_root.join("virtual").join(&version.assets))),
        ("assets_index_name", version.assets.clone()),
        ("auth_session", session.access_token.clone()),
        ("auth_player_name", session.name.clone()),
        ("auth_uuid", session.uuid.clone()),
        ("auth_access_token", session.access_token.clone()),
        ("auth_xuid", session.xuid.clone().unwrap_or_else(|| "0".into())),
        ("clientid", CLIENT_ID.into()),
        ("user_type", session.user_type.into()),
        ("user_properties", "{}".into()),
        ("resolution_width", width.clone()),
        ("resolution_height", height.clone()),
    ]);
    let mut args = vec!["-Xms512M".to_string(), format!("-Xmx{}M", data["memoryMb"].as_i64().unwrap_or(4096))];
    args.extend(version.jvm.iter().map(|a| fill(a, &values)));
    args.extend(split_args(data["jvmArgs"].as_str().unwrap_or_default()));
    args.push(version.main_class.clone());
    // The version id shown in game is the loader's; JVM templates keep the base jar name.
    let mut game_values = values.clone();
    game_values.insert("version_name", resolved_id.clone());
    args.extend(version.game.iter().map(|a| fill(a, &game_values)));
    if resolution["fullscreen"] == true {
        args.push("--fullscreen".into());
    } else if !args.iter().any(|a| a == "--width") {
        args.extend(["--width".into(), width, "--height".into(), height]);
    }

    let logs = instance.join("logs");
    std::fs::create_dir_all(&logs)?;
    let log_path = logs.join(format!("pleton-{}.log", util::now_iso().replace([':', '.'], "-")));
    let mut log_file = std::fs::File::create(&log_path)?;
    let name = profile["name"].as_str().unwrap_or_default().to_string();
    let java_exe = runtime["path"].as_str().unwrap_or_default().replace("javaw.exe", "java.exe");
    let _ = writeln!(log_file, "PLETON {BRAND} {}\nProfile: {name} ({resolved_id})\nAccount: {}\nJava: {java_exe}\n", util::now_iso(), session.name);

    let mut child = process::command(&java_exe)
        .args(&args)
        .current_dir(&game_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| AppError::new("LAUNCH_FAILED", tr!("Minecraft no pudo abrirse: {e}", "Minecraft could not start: {e}")))?;
    let pid = child.id().unwrap_or(0);
    *CURRENT.lock().unwrap() = Some(Running { profile_id: profile_id.to_string(), name: name.clone(), started_at: util::now_ms(), pid, stopped: false });

    let output = Arc::new(Mutex::new(Output { file: log_file, recent: VecDeque::new(), pending: Vec::new() }));
    let readers = [
        child.stdout.take().map(|s| tokio::spawn(follow(s, "stdout", profile_id.to_string(), output.clone()))),
        child.stderr.take().map(|s| tokio::spawn(follow(s, "stderr", profile_id.to_string(), output.clone()))),
    ];
    events::emit(events::GAME_STATE, state());
    events::toast_key("success", "toast.gameStarted", None, json!({ "name": name }));
    logger::info(&format!("Minecraft launched {profile_id} {resolved_id} pid {pid}"));
    profiles::record_play_start(profile_id);

    let profile_id = profile_id.to_string();
    tokio::spawn(async move {
        let code = child.wait().await.ok().and_then(|s| s.code());
        for reader in readers.into_iter().flatten() {
            let _ = tokio::time::timeout(Duration::from_secs(3), reader).await;
        }
        finish(&profile_id, code, &log_path, &output);
    });
    Ok(())
}

struct Output {
    file: std::fs::File,
    recent: VecDeque<String>,
    pending: Vec<(&'static str, String)>,
}

async fn follow(stream: impl tokio::io::AsyncRead + Unpin, kind: &'static str, profile_id: String, output: Arc<Mutex<Output>>) {
    let mut reader = BufReader::new(stream);
    let mut bytes = Vec::new();
    loop {
        bytes.clear();
        match reader.read_until(b'\n', &mut bytes).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        let line = String::from_utf8_lossy(&bytes).replace('\0', "").trim_end().to_string();
        if line.is_empty() {
            continue;
        }
        let schedule = {
            let mut out = output.lock().unwrap();
            let _ = writeln!(out.file, "{line}");
            out.recent.push_back(line.clone());
            if out.recent.len() > 800 {
                out.recent.pop_front();
            }
            out.pending.push((kind, line));
            out.pending.len() == 1
        };
        // Batch lines so a chatty modpack does not flood the interface.
        if schedule {
            let (output, profile_id) = (output.clone(), profile_id.clone());
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(150)).await;
                flush(&profile_id, &output);
            });
        }
    }
}

fn flush(profile_id: &str, output: &Mutex<Output>) {
    let pending = std::mem::take(&mut output.lock().unwrap().pending);
    for stream in ["stdout", "stderr"] {
        let lines: Vec<&String> = pending.iter().filter(|p| p.0 == stream).map(|p| &p.1).collect();
        if !lines.is_empty() {
            events::emit(events::GAME_LOG, json!({ "profileId": profile_id, "edition": "java", "lines": lines, "stream": stream }));
        }
    }
}

fn finish(profile_id: &str, code: Option<i32>, log_path: &Path, output: &Mutex<Output>) {
    flush(profile_id, output);
    let Some(game) = CURRENT.lock().unwrap().take() else { return };
    let duration = util::now_ms() - game.started_at;
    profiles::record_play_end(profile_id, duration);
    let crashed = !game.stopped && code != Some(0);
    events::emit(events::GAME_STATE, state());
    let diagnosis = crashed
        .then(|| diagnose::analyze(output.lock().unwrap().recent.make_contiguous()))
        .flatten();
    events::emit(events::GAME_EXIT, json!({ "profileId": profile_id, "edition": "java", "code": code, "crashed": crashed, "logPath": log_path, "diagnosis": diagnosis }));
    if game.stopped {
        logger::info("Minecraft stopped by user");
    } else if crashed {
        let tail: Vec<String> = output.lock().unwrap().recent.iter().rev().take(8).rev().cloned().collect();
        logger::error(&format!("Minecraft crashed ({code:?}): {}", tail.join(" ").chars().take(800).collect::<String>()));
    } else {
        events::toast_key("info", "toast.gameClosed", None, json!({ "name": game.name }));
    }
}

pub async fn stop() {
    let pid = CURRENT.lock().unwrap().as_mut().map(|g| {
        g.stopped = true;
        g.pid
    });
    if let Some(pid) = pid {
        process::kill_tree(pid).await;
    }
}
