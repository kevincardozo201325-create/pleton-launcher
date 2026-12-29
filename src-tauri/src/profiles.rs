//! Instances: one folder per profile with a profile.json.
use crate::error::{err, AppError, Result};
use crate::settings::{self, DEFAULT_JVM_ARGS, MAX_MEMORY_MB, MIN_MEMORY_MB};
use crate::memory;
use crate::{events, icons, logger, paths, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

const MAX_ICON_BYTES: u64 = 2 * 1024 * 1024;

pub fn read_raw(id: &str) -> Option<Value> {
    if id.is_empty() || id.contains(['/', '\\', ':']) || id.starts_with('.') {
        return None;
    }
    let profile: Value = util::read_json_opt(&paths::profile_file(&settings::data_root(), id))?;
    let valid = profile["id"].is_string()
        && profile["name"].is_string()
        && matches!(profile["edition"].as_str(), Some("java" | "bedrock"));
    valid.then_some(profile)
}

fn raw(id: &str) -> Result<Value> {
    read_raw(id).ok_or_else(|| AppError::new("PROFILE_NOT_FOUND", tr!("No se encontró la instancia.", "Profile not found.")))
}

pub fn save(profile: &Value) -> Result<()> {
    let id = profile["id"].as_str().unwrap_or_default();
    util::write_json(&paths::profile_file(&settings::data_root(), id), profile)
}

fn decorate(mut profile: Value) -> Value {
    let root = settings::data_root();
    let id = profile["id"].as_str().unwrap_or_default().to_string();
    let mut custom = None;
    if profile["icon"].is_string() {
        let file = paths::profile_dir(&root, &id).join("icon.png");
        if std::fs::metadata(&file).is_ok_and(|m| m.len() <= MAX_ICON_BYTES) {
            custom = std::fs::read(&file).ok().map(|b| format!("data:image/png;base64,{}", B64.encode(b)));
        }
    }
    let java = profile["edition"] == "java";
    let automatic = if custom.is_none() && java { icons::automatic(&root, &id) } else { None };
    if custom.is_none() && java {
        icons::queue(root, id.clone());
    }
    if custom.is_some() {
        profile["iconSource"] = json!("custom");
    } else if automatic.is_some() {
        profile["iconSource"] = json!("mod");
    }
    profile["icon"] = json!(custom.or(automatic));
    // Unless the player fixed a figure, the memory follows the machine and the instance.
    if java && profile["java"].is_object() {
        let auto = profile["java"]["memoryManual"] != true;
        if auto {
            let version = profile["java"]["versionId"].as_str().unwrap_or_default().to_string();
            profile["java"]["memoryMb"] = json!(memory::automatic(&paths::profile_game_dir(&settings::data_root(), &id), &version));
        }
    }
    for key in ["playCount", "playTimeMs"] {
        if !profile[key].is_number() {
            profile[key] = json!(0);
        }
    }
    if profile.get("lastPlayedAt").is_none() {
        profile["lastPlayedAt"] = Value::Null;
    }
    if !profile["updatedAt"].is_string() {
        profile["updatedAt"] = profile["createdAt"].clone();
    }
    profile
}

pub fn list() -> Vec<Value> {
    let root = paths::instances_root(&settings::data_root());
    let _ = std::fs::create_dir_all(&root);
    let mut profiles: Vec<Value> = util::entries(&root)
        .into_iter()
        .filter(|(_, dir)| *dir)
        .filter_map(|(id, _)| read_raw(&id))
        .map(decorate)
        .collect();
    profiles.sort_by(|a, b| {
        let java = |p: &Value| p["edition"] != "java";
        java(a).cmp(&java(b)).then_with(|| b["updatedAt"].as_str().cmp(&a["updatedAt"].as_str()))
    });
    profiles
}

pub fn broadcast() {
    events::emit(events::PROFILES, list());
}

pub fn get(id: &str) -> Result<Value> {
    raw(id).map(decorate)
}

pub fn game_dir(id: &str) -> Result<PathBuf> {
    raw(id)?;
    let dir = paths::profile_game_dir(&settings::data_root(), id);
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn sanitize_name(name: &str) -> Result<String> {
    let trimmed = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if trimmed.is_empty() || trimmed.chars().count() > 48 {
        return err("INVALID_PROFILE_NAME", tr!("El nombre de la instancia debe tener entre 1 y 48 caracteres.", "Profile name must be between 1 and 48 characters."));
    }
    Ok(trimmed)
}

fn resolution(value: &Value) -> Value {
    let base = settings::get()["java"]["resolution"].clone();
    let pick = |k: &str| if value[k].is_null() { base[k].clone() } else { value[k].clone() };
    json!({
        "width": settings::clamp(&pick("width"), 320, 7680, 1280),
        "height": settings::clamp(&pick("height"), 240, 4320, 720),
        "fullscreen": pick("fullscreen").as_bool().unwrap_or(false)
    })
}

fn memory_value(value: &Value) -> i64 {
    let fallback = settings::get()["java"]["defaultMemoryMb"].as_i64().unwrap_or(4096);
    settings::clamp(value, MIN_MEMORY_MB, MAX_MEMORY_MB, fallback)
}

/// `None` keeps the current picture, `Some(null or "")` removes it.
fn save_icon(id: &str, icon: Option<&Value>) -> Result<Value> {
    let file = paths::profile_dir(&settings::data_root(), id).join("icon.png");
    let Some(icon) = icon else {
        return Ok(if file.exists() { json!("icon.png") } else { Value::Null });
    };
    let Some(data) = icon.as_str().filter(|s| !s.is_empty()) else {
        let _ = std::fs::remove_file(&file);
        return Ok(Value::Null);
    };
    let encoded = ["png", "jpeg", "jpg", "webp"]
        .iter()
        .find_map(|t| data.strip_prefix(&format!("data:image/{t};base64,")));
    let Some(bytes) = encoded.and_then(|e| B64.decode(e).ok()) else {
        return err("INVALID_ICON", tr!("El icono debe ser una imagen PNG, JPEG o WebP.", "Profile icon must be a PNG, JPEG or WebP image."));
    };
    if bytes.len() as u64 > MAX_ICON_BYTES {
        return err("ICON_TOO_LARGE", tr!("El icono debe pesar menos de 2 MB.", "Profile icon must be smaller than 2 MB."));
    }
    util::write_atomic(&file, &bytes)?;
    Ok(json!("icon.png"))
}

pub fn create(input: &Value) -> Result<Value> {
    let config = settings::get();
    let name = sanitize_name(input["name"].as_str().unwrap_or_default())?;
    let edition = if input["edition"] == "bedrock" { "bedrock" } else { "java" };
    if config["editions"][edition] != true {
        let label = if edition == "java" { "Java" } else { "Bedrock" };
        return err("EDITION_DISABLED", tr!("La edición {label} está desactivada en Ajustes.", "{label} Edition is disabled in settings."));
    }
    let id = util::uuid();
    let now = util::now_iso();
    let mut profile = json!({
        "id": id, "name": name, "edition": edition, "icon": null,
        "createdAt": now, "updatedAt": now, "lastPlayedAt": null, "playCount": 0, "playTimeMs": 0
    });
    if edition == "java" {
        let java = &input["java"];
        let version = java["versionId"].as_str().unwrap_or_default();
        if version.is_empty() {
            return err("VERSION_REQUIRED", tr!("Elige una versión de Minecraft para esta instancia.", "Choose a Minecraft version for this profile."));
        }
        if !valid_version_id(version) {
            return err("INVALID_VERSION", tr!("Versión de Minecraft no válida.", "Invalid Minecraft version id."));
        }
        let loader = java["loader"].as_str().unwrap_or("vanilla");
        let mut data = json!({
            "versionId": version,
            "loader": loader,
            "memoryMb": memory_value(&java["memoryMb"]),
            "memoryManual": java["memoryManual"] == true,
            "jvmArgs": java["jvmArgs"].as_str().map(str::to_string)
                .or_else(|| config["java"]["defaultJvmArgs"].as_str().map(str::to_string))
                .unwrap_or_else(|| DEFAULT_JVM_ARGS.to_string()),
            "resolution": resolution(&java["resolution"])
        });
        if loader != "vanilla" {
            if let Some(v) = java["loaderVersion"].as_str().filter(|v| !v.is_empty()) {
                data["loaderVersion"] = json!(v);
            }
        }
        if let Some(path) = java["javaPath"].as_str().filter(|v| !v.is_empty()) {
            data["javaPath"] = json!(path);
        }
        profile["java"] = data;
    } else {
        profile["bedrock"] = json!({});
    }
    std::fs::create_dir_all(paths::profile_game_dir(&settings::data_root(), &id))?;
    profile["icon"] = save_icon(&id, Some(&input["iconDataUrl"]))?;
    save(&profile)?;
    if config["defaultProfileId"].is_null() {
        settings::set("defaultProfileId", json!(id));
    }
    logger::info(&format!("Profile created {id} ({edition})"));
    Ok(decorate(profile))
}

pub fn valid_version_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && !id.starts_with('.') && id.chars().all(|c| c.is_ascii_alphanumeric() || "._+-".contains(c))
}

pub fn update(id: &str, patch: &Value) -> Result<Value> {
    let mut profile = raw(id)?;
    if let Some(name) = patch["name"].as_str() {
        profile["name"] = json!(sanitize_name(name)?);
    }
    if let Some(icon) = patch.get("iconDataUrl") {
        profile["icon"] = save_icon(id, Some(icon))?;
    }
    if profile["edition"] == "java" {
        if let Some(changes) = patch["java"].as_object() {
            let mut next = profile["java"].as_object().cloned().unwrap_or_default();
            let previous_version = next.get("versionId").cloned().unwrap_or_default();
            next.extend(changes.clone());
            let mut next = Value::Object(next);
            // Setting a figure without saying otherwise, as the crash advice does, fixes it.
            if changes.contains_key("memoryMb") && !changes.contains_key("memoryManual") {
                next["memoryManual"] = json!(true);
            }
            next["memoryMb"] = json!(memory_value(&next["memoryMb"]));
            next["resolution"] = resolution(&next["resolution"]);
            let new_version = !patch["java"]["versionId"].is_null() && patch["java"]["versionId"] != previous_version;
            let object = next.as_object_mut().unwrap();
            if new_version {
                object.remove("resolvedVersionId");
                if patch["java"]["loaderVersion"].is_null() {
                    object.remove("loaderVersion");
                }
            }
            if object.get("loader").and_then(Value::as_str) == Some("vanilla") {
                object.remove("loaderVersion");
                object.remove("resolvedVersionId");
            }
            profile["java"] = next;
        }
    } else if let Some(changes) = patch["bedrock"].as_object() {
        let mut next = profile["bedrock"].as_object().cloned().unwrap_or_default();
        next.extend(changes.clone());
        profile["bedrock"] = Value::Object(next);
    }
    profile["updatedAt"] = json!(util::now_iso());
    save(&profile)?;
    Ok(decorate(profile))
}

pub fn remove(id: &str) -> Result<()> {
    raw(id)?;
    util::remove_path(&paths::profile_dir(&settings::data_root(), id))?;
    if settings::str_at("/defaultProfileId").as_deref() == Some(id) {
        let next = list().first().map(|p| p["id"].clone()).unwrap_or(Value::Null);
        settings::set("defaultProfileId", next);
    }
    logger::info(&format!("Profile removed {id}"));
    Ok(())
}

pub fn duplicate(id: &str) -> Result<Value> {
    let mut copy = raw(id)?;
    let root = settings::data_root();
    let new_id = util::uuid();
    util::copy_dir(&paths::profile_dir(&root, id), &paths::profile_dir(&root, &new_id), true)
        .map_err(|e| AppError::new("PROFILE_COPY_FAILED", tr!("No se pudieron copiar los datos de la instancia: {e}", "Could not copy profile data: {e}")))?;
    let name: String = format!("{} (copia)", copy["name"].as_str().unwrap_or_default()).chars().take(48).collect();
    let now = util::now_iso();
    copy["id"] = json!(new_id);
    copy["name"] = json!(name);
    copy["createdAt"] = json!(now);
    copy["updatedAt"] = json!(now);
    copy["lastPlayedAt"] = Value::Null;
    copy["playCount"] = json!(0);
    copy["playTimeMs"] = json!(0);
    save(&copy)?;
    Ok(decorate(copy))
}

fn manifest(game: &Path, source: &Path, file: &str) -> Value {
    util::read_json_opt(&game.join(file)).or_else(|| util::read_json_opt(&source.join(file))).unwrap_or(Value::Null)
}

fn first_version(text: &str) -> Option<String> {
    regex::Regex::new(r"\d+\.\d+(?:\.\d+)?(?:[-+][A-Za-z0-9._-]+)?").ok()?.find(text).map(|m| m.as_str().to_string())
}

pub fn import_folder(source_path: &str) -> Result<Value> {
    let source = PathBuf::from(source_path);
    if !source.is_dir() {
        return err("IMPORT_FOLDER_INVALID", tr!("Selecciona una carpeta de una instalación de Minecraft.", "Choose the folder of a Minecraft installation."));
    }
    let game = [".minecraft", "minecraft"].iter().map(|n| source.join(n)).find(|p| p.is_dir()).unwrap_or_else(|| source.clone());
    let modrinth = manifest(&game, &source, "modrinth.index.json");
    let instance = manifest(&game, &source, "minecraftinstance.json");
    let kindyr = manifest(&game, &source, "instance.json");
    let curseforge = manifest(&game, &source, "manifest.json");
    let mmc = manifest(&game, &source, "mmc-pack.json");
    let text = |v: &Value| v.as_str().map(str::to_string);
    let mut version = text(&modrinth["dependencies"]["minecraft"])
        .or_else(|| text(&instance["dependencies"]["minecraft"]))
        .or_else(|| text(&instance["versionId"]))
        .or_else(|| text(&curseforge["minecraft"]["version"]))
        .or_else(|| text(&kindyr["mcVersion"]));
    let mut loader = kindyr["loader"]
        .as_str()
        .map(str::to_lowercase)
        .filter(|l| ["vanilla", "fabric", "forge", "neoforge", "quilt"].contains(&l.as_str()))
        .unwrap_or_else(|| "vanilla".to_string());
    let mut loader_version = if loader != "vanilla" { text(&kindyr["loaderVersion"]) } else { None };
    let dependencies = if modrinth["dependencies"].is_object() { &modrinth["dependencies"] } else { &instance["dependencies"] };
    for (key, kind) in [("fabric-loader", "fabric"), ("quilt-loader", "quilt"), ("forge", "forge"), ("neoforge", "neoforge")] {
        if let Some(v) = dependencies[key].as_str() {
            loader = kind.to_string();
            loader_version = Some(v.to_string());
            break;
        }
    }
    if loader_version.is_none() {
        let loaders = curseforge["minecraft"]["modLoaders"].as_array().cloned().unwrap_or_default();
        let entry = loaders.iter().find(|l| l["primary"] == true).or(loaders.first());
        if let Some((kind, v)) = entry.and_then(|e| e["id"].as_str()).and_then(|id| id.split_once('-')) {
            let kind = kind.to_lowercase();
            if ["fabric", "quilt", "neoforge", "forge"].contains(&kind.as_str()) {
                loader = kind;
                loader_version = Some(v.to_string());
            }
        }
    }
    if loader_version.is_none() {
        for component in mmc["components"].as_array().into_iter().flatten() {
            let uid = component["uid"].as_str().unwrap_or_default().to_lowercase();
            if uid == "net.minecraft" {
                version = version.or_else(|| text(&component["version"]));
            }
            if let Some(kind) = ["neoforge", "quilt", "fabric", "forge"].iter().find(|k| uid.contains(**k)) {
                loader = kind.to_string();
                loader_version = text(&component["version"]);
            }
        }
    }
    let version = version.or_else(|| {
        util::entries(&game.join("versions")).into_iter().filter(|(_, d)| *d).find_map(|(n, _)| first_version(&n))
    });
    let Some(version) = version else {
        return err("IMPORT_VERSION_UNKNOWN", tr!("No pude detectar la versión de Minecraft en esa carpeta. Importa un modpack o elige una instalación con manifest.json o modrinth.index.json.", "Could not detect the Minecraft version in that folder. Import a modpack or choose an installation with manifest.json or modrinth.index.json."));
    };
    let entries = util::entries(&game);
    let has_content = entries.iter().any(|(n, _)| ["mods", "saves", "resourcepacks", "shaderpacks", "versions"].contains(&n.to_lowercase().as_str()))
        || [&modrinth, &instance, &curseforge, &mmc, &kindyr].iter().any(|v| !v.is_null());
    if !has_content {
        return err("IMPORT_NOT_MINECRAFT", tr!("La carpeta no parece contener una instalación de Minecraft.", "That folder does not look like a Minecraft installation."));
    }
    let name: String = [&modrinth, &instance, &curseforge, &kindyr]
        .iter()
        .find_map(|v| v["name"].as_str().filter(|n| !n.trim().is_empty()).map(str::to_string))
        .or_else(|| source.file_name().map(|n| n.to_string_lossy().into_owned()))
        .unwrap_or_else(|| "Minecraft".to_string())
        .chars()
        .take(48)
        .collect();
    let profile = create(&json!({
        "name": name, "edition": "java",
        "java": { "versionId": version, "loader": loader, "loaderVersion": loader_version }
    }))?;
    let id = profile["id"].as_str().unwrap_or_default().to_string();
    let destination = game_dir(&id)?;
    const COPYABLE: [&str; 12] = ["mods", "config", "defaultconfigs", "resourcepacks", "shaderpacks", "saves", "datapacks", "screenshots", "options.txt", "servers.dat", "resourcepacks.txt", "shaderpacks.txt"];
    for (entry, is_dir) in entries {
        if !COPYABLE.contains(&entry.to_lowercase().as_str()) {
            continue;
        }
        if is_dir {
            util::copy_dir(&game.join(&entry), &destination.join(&entry), true)?;
        } else {
            std::fs::copy(game.join(&entry), destination.join(&entry))?;
        }
    }
    icons::queue(settings::data_root(), id.clone());
    Ok(json!({ "profileId": id, "profileName": profile["name"], "source": game }))
}

fn sorted_names(path: &Path, extension: Option<&str>) -> Vec<String> {
    let mut names: Vec<String> = util::entries(path)
        .into_iter()
        .filter(|(n, dir)| extension.is_none_or(|e| *dir || n.to_lowercase().ends_with(e)))
        .map(|(n, _)| n)
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    names
}

pub async fn content(id: &str) -> Result<Value> {
    if get(id)?["edition"] != "java" {
        return Ok(json!({ "mods": [], "datapacks": [], "resourcepacks": [], "shaders": [] }));
    }
    let root = game_dir(id)?;
    let metadata_path = root.join(".pleton-content.json");
    let mut metadata: Value = util::read_json_opt(&metadata_path).filter(Value::is_object).unwrap_or_else(|| json!({}));
    let history: Vec<Value> = util::read_json(&paths::download_history_file());
    let normalize = |v: &str| v.replace('\\', "/").to_lowercase();
    let mut changed = false;

    let mut datapacks: Vec<(String, String)> = sorted_names(&root.join("datapacks"), Some(".zip"))
        .into_iter()
        .map(|n| (format!("datapacks/{n}"), n))
        .collect();
    for (world, dir) in util::entries(&root.join("saves")) {
        if dir {
            for pack in sorted_names(&root.join("saves").join(&world).join("datapacks"), Some(".zip")) {
                datapacks.push((format!("saves/{world}/datapacks/{pack}"), format!("{world}/{pack}")));
            }
        }
    }
    let plain = |folder: &str| -> Vec<(String, String)> {
        sorted_names(&root.join(folder), None).into_iter().map(|n| (format!("{folder}/{n}"), n)).collect()
    };
    let groups = [("datapacks", datapacks), ("resourcepacks", plain("resourcepacks")), ("shaders", plain("shaderpacks"))];
    let mut out = json!({ "mods": sorted_names(&root.join("mods"), Some(".jar")) });
    for (group, mut pairs) in groups {
        pairs.sort_by_key(|(_, name)| name.to_lowercase());
        let mut entries = Vec::new();
        for (relative, file_name) in pairs {
            let absolute = root.join(&relative);
            let meta = metadata[&relative].clone();
            let (icon, about) = icons::pack_info(&absolute);
            let base = normalize(relative.rsplit('/').next().unwrap_or(&file_name));
            let tracked = history.iter().rev().filter(|i| !matches!(i["kind"].as_str(), Some("game" | "runtime" | "loader"))).find(|i| {
                i["destination"].as_str().is_some_and(|d| {
                    let d = normalize(d);
                    d == normalize(&absolute.to_string_lossy()) || d.rsplit('/').next() == Some(base.as_str())
                })
            });
            let text = |v: &Value| v.as_str().filter(|s| !s.is_empty()).map(str::to_string);
            let mut title = text(&meta["title"]).or_else(|| tracked.and_then(|t| text(&t["title"])));
            let mut description = text(&meta["description"]).or(about);
            let mut icon_url = text(&meta["iconUrl"]).or_else(|| tracked.and_then(|t| text(&t["iconUrl"])));
            let mut version = text(&meta["versionNumber"]).or_else(|| tracked.and_then(|t| text(&t["subtitle"])));
            let author = text(&meta["author"]);
            if title.is_none() || description.is_none() || icon_url.is_none() || version.is_none() {
                if let Some(found) = icons::modrinth_file_metadata(&absolute).await {
                    title = title.or_else(|| text(&found["title"]));
                    description = description.or_else(|| text(&found["description"]));
                    icon_url = icon_url.or_else(|| text(&found["iconUrl"]));
                    version = version.or_else(|| text(&found["versionNumber"]));
                    metadata[&relative] = json!({ "title": title, "description": description, "author": author, "iconUrl": icon_url, "versionNumber": version });
                    changed = true;
                }
            }
            let mut entry = json!({ "fileName": file_name, "relativePath": relative, "iconUrl": icon_url, "iconDataUrl": icon });
            for (key, value) in [("title", title), ("description", description), ("author", author), ("versionNumber", version)] {
                if let Some(v) = value {
                    entry[key] = json!(v);
                }
            }
            entries.push(entry);
        }
        out[group] = Value::Array(entries);
    }
    if changed {
        let _ = util::write_json(&metadata_path, &metadata);
    }
    Ok(out)
}

pub async fn remove_content(id: &str, relative: &str) -> Result<Value> {
    if get(id)?["edition"] != "java" {
        return err("NOT_JAVA_PROFILE", tr!("El contenido solo está disponible para instancias Java Edition.", "Content is only available for Java Edition instances."));
    }
    let normalized = relative.replace('\\', "/");
    let parts: Vec<&str> = normalized.split('/').collect();
    let zip = |n: &str| n.to_lowercase().ends_with(".zip");
    let allowed = match parts.as_slice() {
        ["datapacks", file] => zip(file),
        ["saves", _, "datapacks", file] => zip(file),
        ["resourcepacks" | "shaderpacks", name] => !name.is_empty(),
        _ => false,
    };
    if !allowed || parts.iter().any(|p| p.chars().all(|c| c == '.' || c == ' ')) {
        return err("INVALID_CONTENT_PATH", tr!("Ruta de contenido no válida.", "Invalid content path."));
    }
    let root = game_dir(id)?;
    util::remove_path(&util::safe_join(&root, &normalized)?)?;
    let meta_path = root.join(".pleton-content.json");
    let mut metadata: Value = util::read_json(&meta_path);
    if metadata.as_object_mut().and_then(|o| o.remove(&normalized)).is_some() {
        util::write_json(&meta_path, &metadata)?;
    }
    content(id).await
}

pub fn record_play_start(id: &str) {
    if let Some(mut profile) = read_raw(id) {
        let now = util::now_iso();
        profile["lastPlayedAt"] = json!(now);
        profile["updatedAt"] = json!(now);
        profile["playCount"] = json!(profile["playCount"].as_i64().unwrap_or(0) + 1);
        let _ = save(&profile);
    }
}

pub fn record_play_end(id: &str, duration_ms: i64) {
    if let Some(mut profile) = read_raw(id) {
        profile["playTimeMs"] = json!(profile["playTimeMs"].as_i64().unwrap_or(0) + duration_ms.max(0));
        let _ = save(&profile);
    }
}
