//! Modpack installation (.mrpack and CurseForge zip) into a new instance.
use crate::downloads::{self, Operation, Progress, Request};
use crate::error::{err, AppError, Result};
use crate::{archive, content, curseforge, http, icons, logger, mods, paths, profiles, settings, util};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub fn cache_root() -> PathBuf {
    paths::cache_root(&settings::data_root()).join("modpacks")
}

struct Pending {
    title: String,
    url: Option<String>,
    destination: PathBuf,
    hashes: http::Hashes,
    size: u64,
    required: bool,
    meta: Option<Value>,
}

fn normalise_loader(value: &str) -> &'static str {
    let lower = value.to_lowercase();
    ["neoforge", "forge", "quilt", "fabric"].into_iter().find(|l| lower.contains(l)).unwrap_or("vanilla")
}

struct Info {
    mrpack: bool,
    name: String,
    minecraft: String,
    loader: &'static str,
    loader_version: Option<String>,
    manifest: Value,
}

fn read_value(path: &Path) -> Value {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok())
        .unwrap_or(Value::Null)
}

fn detect(work: &Path) -> Result<Info> {
    let index = work.join("modrinth.index.json");
    if index.is_file() {
        let manifest = read_value(&index);
        if manifest["game"] != "minecraft" {
            return err("MODPACK_INVALID", tr!("El archivo .mrpack no contiene un índice válido de Modrinth.", "The .mrpack file does not contain a valid Modrinth index."));
        }
        let deps = &manifest["dependencies"];
        let Some(minecraft) = deps["minecraft"].as_str().filter(|v| !v.is_empty()).map(str::to_string) else {
            return err("MODPACK_INVALID", tr!("El modpack no indica la versión de Minecraft.", "The modpack does not declare a Minecraft version."));
        };
        let found = [("fabric-loader", "fabric"), ("quilt-loader", "quilt"), ("neoforge", "neoforge"), ("forge", "forge")]
            .into_iter()
            .find_map(|(key, loader)| deps[key].as_str().map(|v| (loader, v.to_string())));
        return Ok(Info {
            mrpack: true,
            name: manifest["name"].as_str().unwrap_or("Modpack").to_string(),
            minecraft,
            loader: found.as_ref().map_or("vanilla", |f| f.0),
            loader_version: found.map(|f| f.1),
            manifest,
        });
    }
    let path = work.join("manifest.json");
    if path.is_file() {
        let manifest = read_value(&path);
        if !manifest["manifestType"].as_str().is_some_and(|t| t.eq_ignore_ascii_case("minecraftModpack")) {
            return err("MODPACK_INVALID", tr!("El ZIP no contiene un manifiesto de modpack de CurseForge válido.", "The ZIP does not contain a valid CurseForge modpack manifest."));
        }
        let Some(minecraft) = manifest["minecraft"]["version"].as_str().map(str::to_string) else {
            return err("MODPACK_INVALID", tr!("El modpack de CurseForge no indica la versión de Minecraft.", "The CurseForge modpack does not state a Minecraft version."));
        };
        let loaders = manifest["minecraft"]["modLoaders"].as_array().cloned().unwrap_or_default();
        let raw = loaders
            .iter()
            .find(|l| l["primary"] == true)
            .or(loaders.first())
            .and_then(|l| l["id"].as_str())
            .unwrap_or("vanilla")
            .to_string();
        let (loader, version) = match raw.split_once('-') {
            Some((name, version)) => (normalise_loader(name), Some(version.trim().to_string()).filter(|v| !v.is_empty())),
            None => (normalise_loader(&raw), None),
        };
        return Ok(Info {
            mrpack: false,
            name: manifest["name"].as_str().unwrap_or("Modpack").to_string(),
            minecraft,
            loader,
            loader_version: version,
            manifest,
        });
    }
    err("MODPACK_UNSUPPORTED", tr!("El archivo no es un modpack de Modrinth (.mrpack) ni de CurseForge (.zip con manifest.json).", "The file is not a Modrinth (.mrpack) or CurseForge (.zip with manifest.json) modpack."))
}

fn unique_name(desired: &str) -> String {
    let base: String = desired.trim().chars().take(40).collect();
    let base = if base.is_empty() { "Modpack".to_string() } else { base };
    let existing: Vec<String> = profiles::list().iter().filter_map(|p| p["name"].as_str().map(str::to_lowercase)).collect();
    let mut name = base.clone();
    let mut index = 2;
    while existing.contains(&name.to_lowercase()) {
        name = format!("{base} {index}").chars().take(48).collect();
        index += 1;
    }
    name
}

fn mrpack_files(manifest: &Value, game: &Path, warnings: &mut Vec<String>, skipped: &mut u32) -> Result<Vec<Pending>> {
    let Some(files) = manifest["files"].as_array() else { return err("MODPACK_INVALID", tr!("El índice del modpack está vacío.", "The modpack index is empty.")) };
    let mut out = Vec::new();
    for file in files {
        let client = file["env"]["client"].as_str().unwrap_or("required");
        if client == "unsupported" {
            *skipped += 1;
            continue;
        }
        let path = file["path"].as_str().unwrap_or("");
        let destination = match util::safe_join(game, path) {
            Ok(d) if d != game => d,
            _ => {
                *skipped += 1;
                warnings.push(tr!("Ruta insegura ignorada: {path}", "Unsafe path skipped: {path}"));
                continue;
            }
        };
        out.push(Pending {
            title: path.rsplit('/').next().unwrap_or(path).to_string(),
            url: file["downloads"].as_array().into_iter().flatten().filter_map(Value::as_str).find(|u| u.starts_with("https://")).map(str::to_string),
            destination,
            hashes: http::Hashes {
                sha1: file["hashes"]["sha1"].as_str().map(str::to_string),
                sha512: file["hashes"]["sha512"].as_str().map(str::to_string),
                sha256: None,
            },
            size: file["fileSize"].as_u64().unwrap_or(0),
            required: client == "required",
            meta: None,
        });
    }
    Ok(out)
}

async fn curseforge_files(manifest: &Value, game: &Path, warnings: &mut Vec<String>, skipped: &mut u32) -> Result<Vec<Pending>> {
    let requested: Vec<&Value> = manifest["files"].as_array().into_iter().flatten().filter(|f| f["fileID"].is_number()).collect();
    if requested.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<i64> = requested.iter().filter_map(|f| f["fileID"].as_i64()).collect();
    let files = curseforge::files_by_ids(&ids).await?;
    let mut mod_ids: Vec<i64> = files.iter().filter_map(|f| f["modId"].as_i64()).collect();
    mod_ids.sort();
    mod_ids.dedup();
    let found = curseforge::mods_by_ids(&mod_ids).await.unwrap_or_else(|e| {
        warnings.push(tr!("No se pudo clasificar el contenido CurseForge: {}", "Could not classify the CurseForge content: {}", e.message));
        Vec::new()
    });
    let mut out = Vec::new();
    for wanted in requested {
        let Some(file) = files.iter().find(|f| f["id"] == wanted["fileID"]) else {
            *skipped += 1;
            warnings.push(tr!("Proyecto {}: el archivo {} ya no está disponible.", "Project {}: file {} is no longer available.", wanted["projectID"], wanted["fileID"]));
            continue;
        };
        let item = found.iter().find(|m| m["id"] == file["modId"]);
        let class = item.and_then(|m| m["classId"].as_i64());
        let kind = curseforge::CLASS_IDS.iter().find(|(_, id)| Some(*id) == class).map(|(k, _)| *k);
        let name = util::safe_file_name(file["fileName"].as_str().unwrap_or(""), "download");
        let jar = name.to_lowercase().ends_with(".jar");
        let folder = match kind {
            Some("resourcepack") => "resourcepacks",
            Some("shader") => "shaderpacks",
            Some("mod" | "modpack") => "mods",
            Some("datapack") => "datapacks",
            _ if jar => "mods",
            _ => {
                *skipped += 1;
                warnings.push(tr!("{name}: tipo de contenido no instalable desde un modpack.", "{name}: this content type cannot be installed from a modpack."));
                continue;
            }
        };
        let url = curseforge::download_url(&file["modId"].to_string(), &file["id"].to_string(), file["downloadUrl"].as_str()).await;
        let hash = |algo: i64| file["hashes"].as_array().into_iter().flatten().find(|h| h["algo"] == algo).and_then(|h| h["value"].as_str()).map(str::to_string);
        let meta = item.filter(|_| kind == Some("mod") || (kind.is_none() && jar)).map(|m| {
            json!({
                "provider": "curseforge", "projectId": m["id"].to_string(), "versionId": file["id"].to_string(),
                "title": m["name"], "iconUrl": m["logo"]["thumbnailUrl"].as_str().or(m["logo"]["url"].as_str()),
                "downloads": m["downloadCount"].as_f64().unwrap_or(0.0) as i64
            })
        });
        out.push(Pending {
            title: file["displayName"].as_str().unwrap_or(&name).to_string(),
            url,
            destination: game.join(folder).join(&name),
            hashes: http::Hashes { sha1: hash(1), sha512: hash(2), sha256: None },
            size: file["fileLength"].as_u64().unwrap_or(0),
            required: wanted["required"] != false,
            meta,
        });
    }
    Ok(out)
}

/// Downloads everything; returns how many transfers ran.
async fn download_all(
    pending: &[Pending],
    batch: (String, String),
    icon: Option<&str>,
    progress: &Progress,
    warnings: &mut Vec<String>,
    skipped: &mut u32,
) -> Result<usize> {
    for file in pending.iter().filter(|f| f.url.is_none()) {
        *skipped += 1;
        warnings.push(tr!("{}: el autor desactivó la descarga desde terceros.", "{}: the author disabled third-party downloads.", file.title));
    }
    let wanted: Vec<&Pending> = pending.iter().filter(|f| f.url.is_some()).collect();
    let total = wanted.len();
    let done = std::sync::atomic::AtomicUsize::new(0);
    let results = futures_util::future::join_all(wanted.iter().map(|file| {
        let batch = batch.clone();
        let done = &done;
        async move {
            let result = match downloads::enqueue(Request {
                title: file.title.clone(),
                subtitle: String::new(),
                provider: String::new(),
                kind: "modpack".into(),
                url: file.url.clone().unwrap_or_default(),
                destination: file.destination.clone(),
                size: file.size,
                hashes: file.hashes.clone(),
                icon_url: icon.map(str::to_string),
                batch,
            }) {
                Ok(id) => downloads::wait_for(&id).await,
                Err(e) => Err(e),
            };
            let count = done.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            progress.stage(&format!("downloading {count}/{total}"), Some(10.0 + count as f64 / total as f64 * 80.0));
            result
        }
    }))
    .await;
    let failures: Vec<(&&Pending, AppError)> = wanted.iter().zip(results).filter_map(|(f, r)| Some((f, r.err()?))).collect();
    for (file, e) in failures.iter().take(3) {
        warnings.push(format!("{}: {}", file.title, e.message));
    }
    let fatal: Vec<_> = failures.iter().filter(|(f, _)| f.required).collect();
    if let Some((_, e)) = fatal.first() {
        return err("MODPACK_DOWNLOAD_FAILED", tr!("No se pudieron descargar {} archivo(s) obligatorios del modpack: {}", "Could not download {} required file(s) of the modpack: {}", fatal.len(), e.message));
    }
    Ok(total)
}

struct Options<'a> {
    archive: &'a Path,
    name: &'a str,
    memory: Option<i64>,
    icon: Option<&'a str>,
}

async fn build(options: &Options<'_>, work: &Path, progress: &Progress, profile_id: &mut Option<String>) -> Result<Value> {
    progress.stage("extracting", None);
    std::fs::create_dir_all(work)?;
    archive::extract(options.archive, work)?;
    let info = detect(work)?;
    progress.stage("creating", Some(8.0));
    let name = unique_name(if options.name.trim().is_empty() { &info.name } else { options.name });
    let profile = profiles::create(&json!({
        "name": name, "edition": "java",
        "java": {
            "versionId": info.minecraft, "loader": info.loader, "loaderVersion": info.loader_version,
            "memoryMb": options.memory, "jvmArgs": settings::str_at("/java/defaultJvmArgs")
        }
    }))?;
    let id = profile["id"].as_str().unwrap_or_default().to_string();
    *profile_id = Some(id.clone());
    let game = paths::profile_game_dir(&settings::data_root(), &id);
    std::fs::create_dir_all(&game)?;
    let mut warnings = Vec::new();
    let mut skipped = 0;
    let pending = if info.mrpack {
        mrpack_files(&info.manifest, &game, &mut warnings, &mut skipped)?
    } else {
        progress.stage("resolving", None);
        curseforge_files(&info.manifest, &game, &mut warnings, &mut skipped).await?
    };
    let batch = (format!("modpack-{id}"), format!("Modpack: {name}"));
    let count = download_all(&pending, batch, options.icon, progress, &mut warnings, &mut skipped).await?;
    progress.stage("overrides", Some(92.0));
    let folders = if info.mrpack {
        vec!["overrides".to_string(), "client-overrides".to_string()]
    } else {
        vec![info.manifest["overrides"].as_str().unwrap_or("overrides").to_string()]
    };
    for folder in folders {
        let source = util::safe_join(work, &folder)?;
        if source != work && source.is_dir() {
            util::copy_dir(&source, &game, true)?;
        }
    }
    if pending.iter().any(|f| f.meta.is_some()) {
        let dir = game.join("mods");
        let mut index = mods::sidecar(&dir);
        for file in &pending {
            if let (Some(meta), Some(file_name)) = (&file.meta, file.destination.file_name()) {
                if file.destination.is_file() {
                    index[file_name.to_string_lossy().as_ref()] = meta.clone();
                }
            }
        }
        mods::write_sidecar(&dir, &index)?;
    }
    icons::queue(settings::data_root(), id.clone());
    logger::info(&format!("Modpack installed: {name} ({count} files, {skipped} skipped)"));
    Ok(json!({ "profileId": id, "profileName": name, "fileCount": count, "skipped": skipped, "warnings": warnings }))
}

async fn install_archive(options: Options<'_>, operation: Operation) -> Result<Value> {
    let work = cache_root().join(format!("install-{}", util::uuid()));
    let progress = operation.handle();
    let mut profile_id = None;
    let mut result = build(&options, &work, &progress, &mut profile_id).await;
    let _ = std::fs::remove_dir_all(&work);
    if let Err(e) = &mut result {
        if let Some(id) = &profile_id {
            let _ = profiles::remove(id);
        }
        if e.code == "UNKNOWN" {
            *e = AppError::new("MODPACK_INSTALL_FAILED", tr!("No se pudo instalar el modpack: {}", "Could not install the modpack: {}", e.message));
        }
    }
    operation.close(result, "completed")
}

pub async fn install_version(provider: &str, info: &Value, version: &Value, memory: Option<i64>) -> Result<Value> {
    if info["kind"] != "modpack" {
        return err("NOT_A_MODPACK", tr!("Este proyecto no es un modpack.", "This project is not a modpack."));
    }
    let name = util::safe_file_name(version["fileName"].as_str().unwrap_or(""), "modpack");
    let expected = if provider == "modrinth" { ".mrpack" } else { ".zip" };
    if !name.to_lowercase().ends_with(expected) {
        return err("MODPACK_FILE_INVALID", tr!("El archivo {name} no es un modpack válido ({})", "The file {name} is not a valid modpack ({})", &expected[1..]));
    }
    let known = version["downloadUrl"].as_str();
    let url = if provider == "modrinth" {
        known.map(str::to_string)
    } else {
        curseforge::download_url(version["projectId"].as_str().unwrap_or(""), version["id"].as_str().unwrap_or(""), known).await
    };
    let Some(url) = url else {
        return err("DOWNLOAD_UNAVAILABLE", tr!("El autor desactivó la descarga del modpack mediante API. Descárgalo desde la web e impórtalo.", "The author disabled API downloads for this modpack. Download it from the website and import it."));
    };
    let title = info["title"].as_str().unwrap_or("Modpack");
    let operation = Operation::new(&tr!("Instalando {title}", "Installing {title}"), version["versionNumber"].as_str().unwrap_or(""), "modpack");
    operation.handle().stage("preparing", Some(1.0));
    let archive_path = cache_root().join(&name);
    let id = downloads::enqueue(Request {
        title: title.to_string(),
        subtitle: version["versionNumber"].as_str().unwrap_or("").to_string(),
        provider: provider.to_string(),
        kind: "modpack".into(),
        url,
        destination: archive_path.clone(),
        size: version["fileSize"].as_u64().unwrap_or(0),
        hashes: http::Hashes {
            sha1: version["sha1"].as_str().map(str::to_string),
            sha512: version["sha512"].as_str().map(str::to_string),
            sha256: None,
        },
        icon_url: info["iconUrl"].as_str().map(str::to_string),
        batch: (format!("modpack-{}", info["id"].as_str().unwrap_or("")), format!("Modpack: {title}")),
    })?;
    downloads::wait_for(&id).await?;
    let options = Options { archive: &archive_path, name: title, memory, icon: info["iconUrl"].as_str() };
    install_archive(options, operation).await
}

pub async fn install(request: &Value) -> Result<Value> {
    let provider = request["provider"].as_str().unwrap_or("");
    let project_id = request["projectId"].as_str().unwrap_or("");
    if provider.is_empty() || project_id.is_empty() {
        return err("INVALID_REQUEST", tr!("La solicitud del modpack está incompleta.", "The modpack request is incomplete."));
    }
    let (info, version) = content::resolve_modpack(provider, project_id, request["versionId"].as_str()).await?;
    install_version(provider, &info, &version, request["memoryMb"].as_i64()).await
}

pub async fn install_local(path: &Path) -> Result<Value> {
    if !path.is_file() {
        return err("MODPACK_INVALID", tr!("El archivo seleccionado no existe.", "The selected file does not exist."));
    }
    let extension = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if extension != "mrpack" && extension != "zip" {
        return err("MODPACK_INVALID", tr!("Selecciona un archivo .mrpack o un .zip de CurseForge.", "Choose a .mrpack file or a CurseForge .zip."));
    }
    let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "Modpack".into());
    let operation = Operation::new(&tr!("Instalando {name}", "Installing {name}"), "", "modpack");
    install_archive(Options { archive: path, name: &name, memory: None, icon: None }, operation).await
}
