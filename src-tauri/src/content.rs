//! Provider dispatch, favorites, Java/Bedrock installation and worlds.
use crate::downloads::{self, Operation, Request};
use crate::error::{err, AppError, Result};
use crate::{archive, bedrock, curseforge, http, logger, meta, modpack, modrinth, mods, nbt, paths, profiles, settings, util};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

const DEPTH_LIMIT: u8 = 4;

fn str_of<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or("")
}

fn extension(name: &str) -> String {
    Path::new(name).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

pub fn kind_matches_file(kind: &str, file_name: &str) -> bool {
    match kind {
        "mod" => extension(file_name) == "jar",
        "resourcepack" | "shader" | "datapack" | "map" => extension(file_name) == "zip",
        _ => true,
    }
}

fn providers(edition: &str, kind: &str) -> &'static [&'static str] {
    match (edition, kind) {
        ("java", "map") => &["modrinth"],
        ("java", "mod" | "modpack" | "datapack" | "resourcepack" | "shader") => &["modrinth", "curseforge"],
        ("bedrock", "addon" | "resourcepack" | "behaviorpack" | "map" | "skin") => &["curseforge"],
        _ => &[],
    }
}

fn assert_provider(edition: &str, kind: &str, provider: &str) -> Result<()> {
    if provider != "curseforge" && !(provider == "modrinth" && edition == "java") {
        return err("PROVIDER_EDITION_MISMATCH", tr!("Modrinth no tiene contenido de Minecraft: Bedrock Edition.", "Modrinth does not host Minecraft: Bedrock Edition content."));
    }
    if kind != "all" && providers(edition, kind).is_empty() {
        return err("CONTENT_KIND_INVALID", tr!("Este tipo de contenido no está disponible para {edition}.", "This content type is not available for {edition}."));
    }
    if kind != "all" && !providers(edition, kind).contains(&provider) {
        return err("PROVIDER_EDITION_MISMATCH", tr!("Este proveedor no tiene este tipo de contenido.", "This provider does not host this content type."));
    }
    Ok(())
}

fn require_curseforge() -> Result<()> {
    if !settings::flag_at("/curseforge/enabled") {
        return err("CF_DISABLED", tr!("CurseForge está desactivado en Ajustes → Fuentes de contenido.", "CurseForge is turned off in Settings → Content sources."));
    }
    Ok(())
}

pub async fn search(query: &Value) -> Result<Value> {
    let provider = str_of(query, "provider");
    assert_provider(str_of(query, "edition"), query["kind"].as_str().unwrap_or("all"), provider)?;
    if provider == "curseforge" {
        require_curseforge()?;
        curseforge::search(query).await
    } else {
        modrinth::search(query).await
    }
}

pub async fn project(provider: &str, id: &str) -> Result<Value> {
    if provider == "curseforge" {
        require_curseforge()?;
        curseforge::project(id).await
    } else {
        modrinth::project(id).await
    }
}

pub async fn versions(query: &Value) -> Result<Value> {
    let provider = str_of(query, "provider");
    assert_provider(str_of(query, "edition"), "all", provider)?;
    if provider == "curseforge" {
        require_curseforge()?;
        curseforge::versions(query).await
    } else {
        modrinth::versions(query).await
    }
}

pub async fn suggestions(edition: &str, provider: &str) -> Value {
    if edition == "bedrock" {
        let versions = if provider == "curseforge" && settings::flag_at("/curseforge/enabled") {
            curseforge::bedrock_versions().await
        } else {
            Vec::new()
        };
        return json!({ "javaVersions": [], "bedrockVersions": versions });
    }
    let releases: Vec<Value> = match meta::manifest(false).await {
        Ok(manifest) => json!(manifest)["versions"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|v| v["type"] == "release")
            .take(60)
            .map(|v| v["id"].clone())
            .collect(),
        Err(_) => Vec::new(),
    };
    json!({ "javaVersions": releases, "bedrockVersions": [] })
}

fn read_favorites() -> Vec<Value> {
    let data: Value = util::read_json(&paths::favorites_file());
    data["entries"].as_array().cloned().unwrap_or_default().into_iter().filter(|e| e["provider"].is_string() && e["id"].is_string()).collect()
}

fn newest_first(mut entries: Vec<Value>) -> Vec<Value> {
    entries.sort_by_key(|e| -e["addedAt"].as_i64().unwrap_or(0));
    entries
}

pub fn favorites(edition: Option<&str>) -> Vec<Value> {
    newest_first(read_favorites().into_iter().filter(|e| edition.is_none_or(|w| e["edition"] == w)).collect())
}

pub fn toggle_favorite(entry: &Value, favorite: bool) -> Result<Vec<Value>> {
    if !entry["provider"].is_string() || !entry["id"].is_string() || str_of(entry, "title").is_empty() {
        return err("INVALID_FAVORITE", tr!("El favorito está incompleto.", "The favorite entry is incomplete."));
    }
    let mut entries = read_favorites();
    let same = |c: &Value| c["provider"] == entry["provider"] && c["id"] == entry["id"];
    if !favorite {
        entries.retain(|c| !same(c));
    } else if let Some(existing) = entries.iter_mut().find(|c| same(c)) {
        for key in ["title", "description", "iconUrl"] {
            existing[key] = entry[key].clone();
        }
    } else {
        let mut added = entry.clone();
        added["addedAt"] = json!(util::now_ms());
        entries.insert(0, added);
    }
    util::write_json(&paths::favorites_file(), &json!({ "version": 1, "entries": entries }))?;
    Ok(newest_first(entries))
}

/// (project, version) chosen for an install request.
async fn resolve_version(provider: &str, project_id: &str, version_id: Option<&str>, edition: &str, target: Option<(&str, &str)>, kind: &str) -> Result<(Value, Value)> {
    let query = |id: &Value| {
        json!({
            "provider": provider, "projectId": id, "edition": edition,
            "gameVersion": target.map(|t| t.0), "loader": target.map(|t| t.1),
            "kind": if kind.is_empty() { Value::Null } else { json!(kind) }
        })
    };
    let first_match = |list: Value| {
        list.as_array().into_iter().flatten().find(|v| kind_matches_file(kind, str_of(v, "fileName"))).cloned()
    };
    let (info, version) = if provider == "modrinth" {
        let info = modrinth::project(project_id).await?;
        let version = match version_id {
            Some(id) => Some(modrinth::version_by_id(id, info["id"].as_str()).await?),
            None => first_match(modrinth::versions(&query(&info["id"])).await?),
        };
        (info, version)
    } else {
        require_curseforge()?;
        let raw = curseforge::raw_mod(project_id).await?;
        let info = curseforge::project(project_id).await?;
        let version = match version_id {
            Some(id) => Some(curseforge::version_for(&raw, id).await?),
            None => first_match(curseforge::versions(&query(&info["id"])).await?),
        };
        (info, version)
    };
    let Some(version) = version else {
        let title = str_of(&info, "title");
        return err(
            "NO_COMPATIBLE_VERSION",
            match target {
                Some((game, loader)) => tr!("No hay una versión de {title} compatible con Minecraft {game} y {loader}.", "There is no version of {title} compatible with Minecraft {game} and {loader}."),
                None => tr!("No hay una versión descargable de {title}.", "There is no downloadable version of {title}."),
            },
        );
    };
    Ok((info, version))
}

pub async fn resolve_modpack(provider: &str, project_id: &str, version_id: Option<&str>) -> Result<(Value, Value)> {
    assert_provider("java", "modpack", provider)?;
    resolve_version(provider, project_id, version_id, "java", None, "modpack").await
}

async fn download_url(provider: &str, version: &Value) -> Option<String> {
    let known = version["downloadUrl"].as_str();
    if provider == "modrinth" {
        known.map(str::to_string)
    } else {
        curseforge::download_url(str_of(version, "projectId"), str_of(version, "id"), known).await
    }
}

fn request(info: &Value, version: &Value, provider: &str, kind: &str, url: String, destination: PathBuf, batch: (String, String)) -> Request {
    Request {
        title: str_of(info, "title").to_string(),
        subtitle: str_of(version, "versionNumber").to_string(),
        provider: provider.to_string(),
        kind: kind.to_string(),
        url,
        destination,
        size: version["fileSize"].as_u64().unwrap_or(0),
        hashes: http::Hashes {
            sha1: version["sha1"].as_str().map(str::to_string),
            sha512: version["sha512"].as_str().map(str::to_string),
            sha256: None,
        },
        icon_url: info["iconUrl"].as_str().map(str::to_string),
        batch,
    }
}

async fn fetch_file(request: Request) -> Result<()> {
    let id = downloads::enqueue(request)?;
    downloads::wait_for(&id).await
}

fn installed_result(info: &Value, version: &Value, file_name: String, path: Value, profile_id: &str, restart: bool) -> Value {
    json!({
        "installed": [{ "title": info["title"], "fileName": file_name, "path": path, "versionNumber": version["versionNumber"] }],
        "skipped": [], "needsRestart": restart, "profileId": profile_id
    })
}

fn file_name_of(version: &Value) -> String {
    util::safe_file_name(str_of(version, "fileName"), "download")
}

async fn install_bedrock(info: Value, version: Value) -> Result<Value> {
    let name = file_name_of(&version);
    if !["mcpack", "mcaddon", "mcworld", "zip"].contains(&extension(&name).as_str()) {
        return err("BEDROCK_FILE_UNSUPPORTED", tr!("El archivo {name} no es un paquete de Bedrock compatible (.mcpack, .mcaddon o .mcworld).", "The file {name} is not a supported Bedrock package (.mcpack, .mcaddon or .mcworld)."));
    }
    let Some(url) = download_url("curseforge", &version).await else {
        return err("DOWNLOAD_UNAVAILABLE", tr!("El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde CurseForge e impórtalo.", "The author disabled API downloads. Download the file from CurseForge yourself and import it."));
    };
    let destination = paths::downloads_root(&settings::data_root()).join("bedrock").join(&name);
    let batch = (format!("content-{}", util::uuid()), str_of(&info, "title").to_string());
    fetch_file(request(&info, &version, "curseforge", "content", url, destination.clone(), batch)).await?;
    let operation = Operation::new(&tr!("Importando {}", "Importing {}", str_of(&info, "title")), str_of(&version, "versionNumber"), "content");
    operation.handle().stage("importing", Some(30.0));
    let result = bedrock::import(&[destination.clone()]).await.and_then(|(count, message)| {
        if count == 0 {
            err("BEDROCK_IMPORT_EMPTY", message)
        } else {
            Ok(())
        }
    });
    operation.close(result, "completed")?;
    let path = bedrock::status(false).await["contentPath"].clone();
    let path = if path.is_string() { path } else { json!(destination) };
    Ok(installed_result(&info, &version, name, path, "bedrock", true))
}

struct Planned {
    provider: String,
    info: Value,
    version: Value,
    destination: PathBuf,
    file_name: String,
    primary: bool,
}

fn java_destination(kind: &str, game: &Path, file_name: &str, world: Option<&str>) -> std::result::Result<PathBuf, String> {
    let safe = util::safe_file_name(file_name, "download");
    let ext = extension(&safe);
    match kind {
        "mod" if ext == "jar" => Ok(game.join("mods").join(safe)),
        "mod" => Err(tr!("no es un archivo .jar", "it is not a .jar file")),
        "resourcepack" if ext == "zip" => Ok(game.join("resourcepacks").join(safe)),
        "resourcepack" => Err(tr!("no es un paquete .zip", "it is not a .zip pack")),
        "shader" if ext == "zip" => Ok(game.join("shaderpacks").join(safe)),
        "shader" => Err(tr!("no es un shader .zip", "it is not a .zip shader")),
        "datapack" if ext != "zip" => Err(tr!("no es un datapack .zip", "it is not a .zip datapack")),
        "datapack" => {
            let world = world.filter(|w| !w.is_empty()).ok_or(tr!("requiere seleccionar un mundo", "a world must be selected"))?;
            let folder = util::safe_join(&game.join("saves"), world).map_err(|_| tr!("el mundo seleccionado no es válido", "the selected world is not valid"))?;
            Ok(folder.join("datapacks").join(safe))
        }
        _ => Err(tr!("este tipo de contenido no se instala como archivo", "this content type is not installed as a file")),
    }
}

async fn dependency(provider: &str, needed: &Value, target: (&str, &str)) -> Result<Option<(Value, Value)>> {
    if provider == "modrinth" {
        let mut version = match needed["versionId"].as_str() {
            Some(id) => Some(modrinth::version_by_id(id, needed["projectId"].as_str()).await?),
            None => None,
        };
        let Some(project_id) = version.as_ref().and_then(|v| v["projectId"].as_str()).or(needed["projectId"].as_str()).map(str::to_string) else {
            return Ok(None);
        };
        let info = modrinth::project(&project_id).await?;
        if version.is_none() {
            let found = modrinth::versions(&json!({
                "provider": "modrinth", "projectId": info["id"], "edition": "java", "gameVersion": target.0, "loader": target.1
            }))
            .await?;
            version = found.get(0).cloned();
        }
        match version {
            Some(version) => Ok(Some((info, version))),
            None => err("NO_COMPATIBLE_VERSION", tr!("{}: sin versión para Minecraft {} / {}", "{}: no version for Minecraft {} / {}", str_of(&info, "title"), target.0, target.1)),
        }
    } else {
        let id = str_of(needed, "projectId");
        let Some(version) = curseforge::latest_compatible(id, target.0, target.1).await? else {
            return err("NO_COMPATIBLE_VERSION", tr!("CurseForge #{id}: sin archivo compatible", "CurseForge #{id}: no compatible file"));
        };
        let info = curseforge::project(id).await?;
        Ok((info["kind"] != "modpack").then_some((info, version)))
    }
}

async fn plan(provider: &str, info: Value, version: Value, game: &Path, target: (&str, &str), with_dependencies: bool, world: Option<&str>, have: &HashSet<String>) -> (Vec<Planned>, Vec<Value>) {
    let mut planned = Vec::new();
    let mut skipped = Vec::new();
    let mut visited = HashSet::new();
    let mut queue = vec![(info, version, 0u8)];
    while let Some((info, version, depth)) = queue.pop() {
        if !visited.insert(str_of(&info, "id").to_string()) {
            continue;
        }
        // A dependency that is already there would only add a second copy of it.
        if depth > 0 && have.contains(str_of(&info, "id")) {
            continue;
        }
        let destination = match java_destination(str_of(&info, "kind"), game, str_of(&version, "fileName"), world) {
            Ok(path) => path,
            Err(reason) => {
                skipped.push(json!({ "title": info["title"], "reason": reason }));
                continue;
            }
        };
        if with_dependencies && depth < DEPTH_LIMIT {
            for needed in version["dependencies"].as_array().into_iter().flatten().filter(|d| d["type"] == "required") {
                match dependency(provider, needed, target).await {
                    Ok(Some((info, version))) => queue.push((info, version, depth + 1)),
                    Ok(None) => {}
                    Err(e) => skipped.push(json!({ "title": needed["projectId"].as_str().map(str::to_string).unwrap_or_else(|| tr!("Dependencia", "Dependency")), "reason": e.message })),
                }
            }
        }
        planned.push(Planned { provider: provider.to_string(), file_name: file_name_of(&version), destination, primary: depth == 0, info, version });
    }
    (planned, skipped)
}

/// Remembers what was installed so the instance page and the mods page can name it.
fn record(profile_id: &str, entry: &Planned, titles: &HashMap<String, String>) -> Result<()> {
    let kind = str_of(&entry.info, "kind");
    if kind == "mod" {
        let related = |wanted: &str| {
            entry.version["dependencies"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|d| d["type"] == wanted)
                .map(|d| {
                    let mut out = d.clone();
                    if let Some(o) = out.as_object_mut() {
                        o.remove("type");
                        if let Some(title) = d["projectId"].as_str().and_then(|id| titles.get(id)) {
                            o.insert("title".into(), json!(title));
                        }
                    }
                    out
                })
                .collect::<Vec<_>>()
        };
        return mods::record(
            profile_id,
            &entry.file_name,
            json!({
                "provider": entry.provider, "projectId": entry.info["id"], "versionId": entry.version["id"],
                "title": entry.info["title"], "versionNumber": entry.version["versionNumber"],
                "iconUrl": entry.info["iconUrl"], "downloads": entry.info["downloads"],
                "requiredDependencies": related("required"), "incompatible": related("incompatible")
            }),
        );
    }
    let game = paths::profile_game_dir(&settings::data_root(), profile_id);
    let Ok(relative) = entry.destination.strip_prefix(&game) else { return Ok(()) };
    let relative = relative.to_string_lossy().replace('\\', "/");
    let file = game.join(".pleton-content.json");
    let mut current: Value = util::read_json(&file);
    if !current.is_object() {
        current = json!({});
    }
    current[relative] = json!({
        "title": entry.info["title"], "description": entry.info["description"], "author": entry.info["author"],
        "iconUrl": entry.info["iconUrl"], "versionNumber": entry.version["versionNumber"], "provider": entry.provider,
        "projectId": entry.info["id"], "versionId": entry.version["id"], "kind": kind
    });
    util::write_json(&file, &current)
}

async fn run_plan(profile_id: &str, planned: Vec<Planned>, batch_title: String, mut skipped: Vec<Value>) -> Result<Value> {
    if !planned.iter().any(|p| p.primary) {
        return err("CONTENT_INSTALL_FAILED", tr!("No hay nada que instalar.", "There is nothing to install."));
    }
    let batch = (format!("content-{}", util::uuid()), batch_title);
    let titles: HashMap<String, String> = planned.iter().map(|p| (str_of(&p.info, "id").to_string(), str_of(&p.info, "title").to_string())).collect();
    let results = futures_util::future::join_all(planned.iter().map(|entry| {
        let batch = batch.clone();
        async move {
            match download_url(&entry.provider, &entry.version).await {
                Some(url) => fetch_file(request(&entry.info, &entry.version, &entry.provider, "content", url, entry.destination.clone(), batch)).await,
                None => err("DOWNLOAD_UNAVAILABLE", tr!("El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde la web.", "The author disabled API downloads. Download the file from the website yourself.")),
            }
        }
    }))
    .await;
    let mut installed = Vec::new();
    for (entry, result) in planned.iter().zip(results) {
        if let Err(e) = result {
            if entry.primary {
                return err("CONTENT_INSTALL_FAILED", tr!("No se pudo instalar {}: {}", "Could not install {}: {}", str_of(&entry.info, "title"), e.message));
            }
            skipped.push(json!({ "title": entry.info["title"], "reason": e.message }));
            continue;
        }
        if let Err(e) = record(profile_id, entry, &titles) {
            logger::warn(&format!("Could not record installed content: {e}"));
        }
        installed.push(json!({
            "title": entry.info["title"], "fileName": entry.file_name, "path": entry.destination,
            "versionNumber": entry.version["versionNumber"]
        }));
    }
    let restart = installed.iter().any(|i| str_of(i, "fileName").to_lowercase().ends_with(".jar"));
    Ok(json!({ "installed": installed, "skipped": skipped, "needsRestart": restart, "profileId": profile_id }))
}

fn find_world(directory: &Path, depth: u8) -> Option<PathBuf> {
    if directory.join("level.dat").is_file() {
        return Some(directory.to_path_buf());
    }
    if depth >= 2 {
        return None;
    }
    util::entries(directory).into_iter().filter(|(_, dir)| *dir).find_map(|(name, _)| find_world(&directory.join(name), depth + 1))
}

fn free_folder(parent: &Path, base: &str) -> String {
    let mut folder = base.to_string();
    let mut suffix = 2;
    while parent.join(&folder).exists() {
        folder = format!("{base}-{suffix}");
        suffix += 1;
    }
    folder
}

struct TempDir(PathBuf);

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn temp_dir(prefix: &str) -> Result<TempDir> {
    let dir = modpack::cache_root().join(format!("{prefix}-{}", util::uuid()));
    std::fs::create_dir_all(&dir)?;
    Ok(TempDir(dir))
}

/// Copies the world found in `source` into the instance, returning its entry.
fn add_world(profile_id: &str, source: &Path, name: Option<&str>) -> Result<Value> {
    let Some(world) = find_world(source, 0) else {
        return err("WORLD_INVALID", tr!("No encontré level.dat. El archivo o carpeta no contiene un mundo Java válido.", "level.dat was not found. The file or folder does not contain a valid Java world."));
    };
    let folder_name = world.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = name
        .map(str::to_string)
        .or_else(|| nbt::level_name(&world.join("level.dat")))
        .unwrap_or_else(|| folder_name.clone());
    let saves = paths::profile_game_dir(&settings::data_root(), profile_id).join("saves");
    std::fs::create_dir_all(&saves)?;
    let base = [util::slugify(&name), util::slugify(&folder_name)].into_iter().find(|s| !s.is_empty()).unwrap_or_else(|| "world".into());
    let folder = free_folder(&saves, &base);
    let destination = saves.join(&folder);
    util::copy_dir(&world, &destination, false)?;
    Ok(json!({ "folder": folder, "name": name, "path": destination, "lastModified": util::modified_ms(&destination.join("level.dat")) }))
}

pub fn import_world(profile_id: &str, source: &str, is_archive: bool) -> Result<Value> {
    if profiles::get(profile_id)?["edition"] != "java" {
        return err("NOT_JAVA_PROFILE", tr!("Los mundos Java solo se pueden importar a una instancia Java.", "Java worlds can only be imported into a Java instance."));
    }
    let source = PathBuf::from(source);
    if if is_archive { !source.is_file() } else { !source.is_dir() } {
        return err("WORLD_SOURCE_INVALID", tr!("No se encontró el archivo o carpeta del mundo seleccionado.", "The selected world file or folder was not found."));
    }
    if !is_archive {
        return add_world(profile_id, &source, None);
    }
    if extension(&source.to_string_lossy()) != "zip" {
        return err("WORLD_ARCHIVE_INVALID", tr!("Selecciona un mundo Java en formato .zip.", "Choose a Java world in .zip format."));
    }
    let temp = temp_dir("world-import")?;
    archive::extract(&source, &temp.0)?;
    add_world(profile_id, &temp.0, None)
}

pub async fn install(input: &Value) -> Result<Value> {
    let (provider, project_id, kind) = (str_of(input, "provider"), str_of(input, "projectId"), str_of(input, "kind"));
    if provider.is_empty() || project_id.is_empty() || kind.is_empty() {
        return err("INVALID_REQUEST", tr!("La solicitud de contenido está incompleta.", "The content request is incomplete."));
    }
    let profile_id = str_of(input, "profileId");
    let mut profile = Value::Null;
    let edition = if !profile_id.is_empty() && profile_id != "bedrock" {
        profile = profiles::get(profile_id)?;
        str_of(&profile, "edition").to_string()
    } else if ["addon", "behaviorpack", "skin"].contains(&kind) {
        "bedrock".to_string()
    } else {
        "java".to_string()
    };
    assert_provider(&edition, kind, provider)?;
    let target = (profile["edition"] == "java" && profile["java"].is_object())
        .then(|| (str_of(&profile["java"], "versionId"), str_of(&profile["java"], "loader")));
    let (info, version) = resolve_version(provider, project_id, input["versionId"].as_str(), &edition, target, kind).await?;
    if info["kind"] == "modpack" || kind == "modpack" {
        let name = file_name_of(&version);
        let result = Box::pin(modpack::install_version(provider, &info, &version, None)).await?;
        let id = str_of(&result, "profileId").to_string();
        return Ok(installed_result(&info, &version, name, json!(id), &id, false));
    }
    if edition == "bedrock" {
        return install_bedrock(info, version).await;
    }
    let Some(target) = target else {
        return err("PROFILE_REQUIRED", tr!("Selecciona un perfil de Java Edition para instalar este contenido.", "Choose a Java Edition instance to install this content."));
    };
    let world = input["worldFolder"].as_str();
    if kind == "datapack" && world.is_none_or(str::is_empty) {
        return err("WORLD_REQUIRED", tr!("Selecciona el mundo donde instalar el datapack.", "Choose the world to install the datapack in."));
    }
    let have = installed_projects(profile_id).await;
    let repeated = match kind {
        "mod" | "resourcepack" | "shader" => have.ids.contains(str_of(&info, "id")),
        "datapack" => world.and_then(|w| have.worlds.get(w)).is_some_and(|ids| ids.contains(str_of(&info, "id"))),
        _ => false,
    };
    if repeated {
        let title = str_of(&info, "title");
        return err("ALREADY_INSTALLED", tr!("{title} ya está instalado en esta instancia.", "{title} is already installed in this instance."));
    }
    let Some(url) = download_url(provider, &version).await else {
        return err("DOWNLOAD_UNAVAILABLE", tr!("El autor desactivó la descarga mediante API. Descarga el archivo manualmente desde la web e impórtalo.", "The author disabled API downloads. Download the file from the website and import it."));
    };
    let mut info = info;
    info["kind"] = json!(kind);
    let title = str_of(&info, "title").to_string();
    let name = file_name_of(&version);
    let game = paths::profile_game_dir(&settings::data_root(), profile_id);
    std::fs::create_dir_all(&game)?;
    if kind == "map" {
        let zip = paths::downloads_root(&settings::data_root()).join("maps").join(&name);
        let batch = (format!("content-{}", util::uuid()), title.clone());
        fetch_file(request(&info, &version, provider, "content", url, zip.clone(), batch)).await?;
        let temp = temp_dir("map")?;
        archive::extract(&zip, &temp.0)?;
        let world = add_world(profile_id, &temp.0, Some(&title))
            .map_err(|_| AppError::new("MAP_INVALID", tr!("El archivo del mapa no contiene una carpeta de mundo de Minecraft (level.dat).", "The map file does not contain a Minecraft world folder (level.dat).")))?;
        return Ok(installed_result(&info, &version, name, world["path"].clone(), profile_id, false));
    }
    if !kind_matches_file(kind, &name) {
        return err("CONTENT_FILE_INVALID", tr!("{name} no es un archivo válido para este tipo de contenido.", "{name} is not a valid file for this content type."));
    }
    let with_dependencies = input["installDependencies"] != false;
    let (planned, skipped) = plan(provider, info, version, &game, target, with_dependencies, world, &have.ids).await;
    run_plan(profile_id, planned, title, skipped).await
}

#[derive(Default)]
struct Projects {
    ids: HashSet<String>,
    worlds: HashMap<String, HashSet<String>>,
}

/// Modrinth project of a file by its hash; `None` is remembered for files it does not know.
static HASHED: LazyLock<Mutex<HashMap<(PathBuf, i64), Option<String>>>> = LazyLock::new(Default::default);

/// Project ids present in a Java instance: recorded installs first, Modrinth by hash for the rest.
async fn installed_projects(profile_id: &str) -> Projects {
    let game = paths::profile_game_dir(&settings::data_root(), profile_id);
    let mods_index: Value = util::read_json(&game.join("mods").join(".pleton-index.json"));
    let content_index: Value = util::read_json(&game.join(".pleton-content.json"));
    // (world of a datapack, file, recorded project id)
    let mut files: Vec<(Option<String>, PathBuf, Option<String>)> = Vec::new();
    let mut list = |folder: String, world: Option<&str>, endings: &[&str], index: Option<&Value>| {
        for (name, is_dir) in util::entries(&game.join(&folder)) {
            let lower = name.to_lowercase();
            if is_dir || !endings.iter().any(|e| lower.ends_with(e)) {
                continue;
            }
            let meta = match index {
                Some(index) => &index[&name],
                None => &content_index[format!("{folder}/{name}")],
            };
            files.push((world.map(str::to_string), game.join(&folder).join(&name), meta["projectId"].as_str().map(str::to_string)));
        }
    };
    list("mods".into(), None, &[".jar", ".jar.disabled"], Some(&mods_index));
    list("resourcepacks".into(), None, &[".zip"], None);
    list("shaderpacks".into(), None, &[".zip"], None);
    for (world, is_dir) in util::entries(&game.join("saves")) {
        if is_dir {
            list(format!("saves/{world}/datapacks"), Some(&world), &[".zip"], None);
        }
    }

    let mut unknown: HashMap<String, (PathBuf, i64)> = HashMap::new();
    for (_, path, id) in &mut files {
        if id.is_some() {
            continue;
        }
        let key = (path.clone(), util::modified_ms(path) as i64);
        if let Some(known) = HASHED.lock().unwrap().get(&key) {
            id.clone_from(known);
        } else if let Ok(hash) = util::hash_file(path, "sha1") {
            unknown.insert(hash, key);
        }
    }
    let hashes: Vec<&String> = unknown.keys().collect();
    for batch in hashes.chunks(100) {
        let body = json!({ "hashes": batch, "algorithm": "sha1" });
        // Offline the files stay unknown and are asked about again next time.
        let Ok(found) = http::json("https://api.modrinth.com/v2/version_files", &[], Some(&body), 15).await else { break };
        for hash in batch {
            let project = found[hash.as_str()]["project_id"].as_str().map(str::to_string);
            HASHED.lock().unwrap().insert(unknown[*hash].clone(), project);
        }
    }

    let mut out = Projects::default();
    for (world, path, id) in files {
        let id = id.or_else(|| HASHED.lock().unwrap().get(&(path.clone(), util::modified_ms(&path) as i64)).cloned().flatten());
        let Some(id) = id else { continue };
        match world {
            Some(world) => out.worlds.entry(world).or_default().insert(id),
            None => out.ids.insert(id),
        };
    }
    out
}

pub async fn installed(profile_id: &str) -> Result<Value> {
    profiles::get(profile_id)?;
    let have = installed_projects(profile_id).await;
    Ok(json!({ "ids": have.ids, "worlds": have.worlds }))
}

pub async fn worlds(profile_id: &str) -> Result<Vec<Value>> {
    let profile = profiles::get(profile_id)?;
    let bedrock_edition = profile["edition"] == "bedrock";
    let roots = if bedrock_edition {
        bedrock::world_roots().await
    } else {
        vec![paths::profile_game_dir(&settings::data_root(), profile_id).join("saves")]
    };
    let mut out = Vec::new();
    for root in roots {
        for (folder, is_dir) in util::entries(&root) {
            let path = root.join(&folder);
            let level = path.join("level.dat");
            let level_name = path.join("levelname.txt");
            if !is_dir || !(level.is_file() || (bedrock_edition && level_name.is_file())) {
                continue;
            }
            let name = if bedrock_edition {
                std::fs::read_to_string(&level_name).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
            } else {
                nbt::level_name(&level)
            };
            let modified = util::modified_ms(&level).max(util::modified_ms(&level_name));
            out.push(json!({ "folder": folder, "name": name.unwrap_or_else(|| folder.clone()), "path": path, "lastModified": modified }));
        }
    }
    out.sort_by_key(|w| -w["lastModified"].as_i64().unwrap_or(0));
    Ok(out)
}

pub async fn install_missing_mods(profile_id: &str) -> Result<Value> {
    let overview = mods::overview(profile_id)?;
    let profile = profiles::get(profile_id)?;
    let (game, loader) = (str_of(&profile["java"], "versionId").to_string(), str_of(&profile["java"], "loader").to_string());
    let saved = mods::sidecar(&mods::directory(profile_id)?);
    let mut installed: HashSet<String> = overview["mods"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["enabled"] == true)
        .filter_map(|m| m["meta"]["projectId"].as_str().map(str::to_string))
        .collect();
    let wanted: Vec<String> = overview["missingDependencies"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["mandatory"] == true)
        .map(|m| str_of(m, "dependencyId").to_string())
        .collect();
    let mut seen = HashSet::new();
    let mut attempts = 0;
    for id in &wanted {
        if !seen.insert(id.to_lowercase()) {
            continue;
        }
        let source = saved
            .as_object()
            .into_iter()
            .flat_map(|o| o.values())
            .flat_map(|e| e["requiredDependencies"].as_array().cloned().unwrap_or_default())
            .find(|r| {
                str_of(r, "title").eq_ignore_ascii_case(id)
                    || r["projectId"].as_str().is_some_and(|p| *id == format!("curseforge:{p}") || *id == format!("{}:{p}", str_of(r, "provider")))
            });
        let result: Result<()> = async {
            let (provider, project_id, version_id) = match &source {
                Some(s) if s["projectId"].is_string() && s["provider"].is_string() => {
                    (str_of(s, "provider").to_string(), str_of(s, "projectId").to_string(), s["versionId"].clone())
                }
                _ => {
                    let found = modrinth::search(&json!({
                        "provider": "modrinth", "edition": "java", "kind": "mod", "query": id, "gameVersion": game,
                        "loader": loader, "sort": "relevance", "offset": 0, "limit": 8
                    }))
                    .await?;
                    let slug = util::slugify(id);
                    let hit = found["hits"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .find(|h| util::slugify(str_of(h, "slug")) == slug || util::slugify(str_of(h, "title")) == slug);
                    let Some(hit) = hit else { return Ok(()) };
                    ("modrinth".to_string(), str_of(hit, "id").to_string(), Value::Null)
                }
            };
            if !installed.insert(project_id.clone()) {
                return Ok(());
            }
            let request = json!({
                "provider": provider, "projectId": project_id, "versionId": version_id, "profileId": profile_id,
                "kind": "mod", "installDependencies": true
            });
            Box::pin(install(&request)).await?;
            attempts += 1;
            Ok(())
        }
        .await;
        if let Err(e) = result {
            logger::warn(&format!("Could not install missing dependency {id}: {e}"));
        }
    }
    if attempts == 0 && !wanted.is_empty() {
        return err("DEPENDENCIES_UNAVAILABLE", tr!("No se encontró una versión compatible de las dependencias que faltan.", "No compatible version of the missing dependencies was found."));
    }
    mods::overview(profile_id)
}
