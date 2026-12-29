//! Single bridge command. Channel names match `src/shared/ipc.ts`.
use crate::error::{err, AppError, Result};
use crate::{accounts, bedrock, content, curseforge, downloads, events, fonts, game, install, java, launchers, logger, meta, modpack, mods, news, profiles, settings, share, skins, updater, util};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::WebviewWindow;

#[tauri::command]
pub async fn pleton(window: WebviewWindow, channel: String, args: Vec<Value>) -> Value {
    let name = channel.strip_prefix("pleton:").unwrap_or(&channel).to_string();
    // Handlers run on their own task so a panic becomes an error instead of a hung promise.
    let outcome = tokio::spawn(async move { handle(window, &name, args).await })
        .await
        .unwrap_or_else(|_| err("UNKNOWN", tr!("Error inesperado de PLETON.", "Unexpected PLETON error.")));
    match outcome {
        Ok(data) => json!({ "ok": true, "data": data }),
        Err(e) => {
            if e.code != "AUTH_CANCELLED" {
                logger::warn(&format!("{channel} failed [{}] {}", e.code, e.message));
            }
            json!({ "ok": false, "error": { "code": e.code, "message": e.message } })
        }
    }
}

struct Args(Vec<Value>);

impl Args {
    fn value(&self, index: usize) -> Value {
        self.0.get(index).cloned().unwrap_or(Value::Null)
    }
    fn text(&self, index: usize) -> String {
        self.value(index).as_str().unwrap_or_default().to_string()
    }
    fn flag(&self, index: usize) -> bool {
        self.value(index).as_bool().unwrap_or(false)
    }
}

async fn pick_directory(title: &str, start: &str) -> Value {
    let title = if title.is_empty() { "Selecciona una carpeta" } else { title };
    let mut dialog = rfd::AsyncFileDialog::new().set_title(title);
    if !start.is_empty() {
        dialog = dialog.set_directory(start);
    }
    json!({ "path": dialog.pick_folder().await.map(|f| f.path().to_path_buf()) })
}

async fn pick_files(title: &str, filters: &[(&str, Vec<String>)], multi: bool) -> Vec<PathBuf> {
    let mut dialog = rfd::AsyncFileDialog::new().set_title(if title.is_empty() { "Selecciona un archivo" } else { title });
    for (name, extensions) in filters {
        dialog = dialog.add_filter(*name, extensions);
    }
    if multi {
        dialog.pick_files().await.unwrap_or_default().iter().map(|f| f.path().to_path_buf()).collect()
    } else {
        dialog.pick_file().await.map(|f| vec![f.path().to_path_buf()]).unwrap_or_default()
    }
}

fn open_path(path: &Path) -> Result<()> {
    open::that_detached(path).map_err(|e| AppError::new("OPEN_PATH_FAILED", e.to_string()))
}

/// The 60 newest images of an instance, inlined so the page can show them.
fn screenshots(dir: &Path) -> Result<Value> {
    std::fs::create_dir_all(dir)?;
    let mut files: Vec<(i64, String, &str)> = util::entries(dir)
        .into_iter()
        .filter(|(_, is_dir)| !is_dir)
        .filter_map(|(name, _)| {
            let mime = match Path::new(&name).extension()?.to_string_lossy().to_lowercase().as_str() {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "webp" => "image/webp",
                "gif" => "image/gif",
                _ => return None,
            };
            Some((util::modified_ms(&dir.join(&name)), name, mime))
        })
        .collect();
    files.sort_by_key(|f| -f.0);
    files.truncate(60);
    let mut out = Vec::new();
    for (modified, name, mime) in files {
        let path = dir.join(&name);
        let data = std::fs::read(&path)?;
        out.push(json!({
            "name": name, "path": path, "modifiedAt": modified, "size": data.len(),
            "dataUrl": format!("data:{mime};base64,{}", B64.encode(&data))
        }));
    }
    Ok(json!(out))
}

fn boot_core() -> Value {
    let config = settings::get();
    let mut game = bedrock::game_state().unwrap_or_else(game::state);
    if game["running"] != true {
        game["pid"] = Value::Null;
    }
    json!({
        "dataRoot": config["dataRoot"],
        "settings": config,
        "accounts": accounts::list(),
        "activeAccount": accounts::active(),
        "appVersion": env!("CARGO_PKG_VERSION"),
        "platform": "win32",
        "microsoft": {
            "available": true, "encryptionAvailable": crate::secure::available(),
            "clientId": "00000000402b5328", "pending": accounts::pending()
        },
        "downloads": downloads::list(),
        "game": game,
        "updateStatus": updater::status()
    })
}

fn migrate_data_root(new_root: &str) -> Result<()> {
    let new_root = std::path::absolute(new_root.trim()).map_err(|_| AppError::new("INVALID_PATH", tr!("Elige una carpeta válida para los datos.", "Choose a valid folder for the data directory.")))?;
    let old_root = settings::data_root();
    let lower = |p: &Path| p.to_string_lossy().to_lowercase();
    if lower(&old_root) == lower(&new_root) {
        return Ok(());
    }
    if game::running() || bedrock::running() {
        return err("GAME_RUNNING", tr!("Cierra Minecraft antes de cambiar la carpeta de datos.", "Close Minecraft before changing the data folder."));
    }
    let inside = |a: &Path, b: &Path| lower(a).starts_with(&format!("{}\\", lower(b)));
    if inside(&new_root, &old_root) || inside(&old_root, &new_root) {
        return err("INVALID_PATH", tr!("La nueva carpeta no puede estar dentro de la carpeta de datos actual (ni contenerla).", "The new folder cannot be inside the current data folder, or contain it."));
    }
    std::fs::create_dir_all(&new_root).map_err(|_| AppError::new("INVALID_PATH", tr!("La carpeta seleccionada no se puede escribir.", "The selected folder is not writable.")))?;
    util::copy_dir(&old_root, &new_root, false)?;
    settings::apply_data_root(&new_root.to_string_lossy());
    java::invalidate();
    Ok(())
}

fn versions_java_installed() -> Vec<Value> {
    profiles::list()
        .iter()
        .filter(|p| p["edition"] == "java" && p["java"].is_object())
        .map(|p| json!({ "id": p["id"], "name": p["name"], "versionId": p["java"]["versionId"], "loader": p["java"]["loader"] }))
        .collect()
}

static LAUNCHING: AtomicBool = AtomicBool::new(false);

async fn launch_java(id: &str, window: &WebviewWindow) -> Result<()> {
    if game::running() || bedrock::running() || LAUNCHING.swap(true, Ordering::SeqCst) {
        return err("GAME_RUNNING", tr!("Minecraft ya se está iniciando o está en ejecución.", "Minecraft is already starting or running."));
    }
    let result = async {
        let profile = profiles::get(id)?;
        if profile["edition"] != "java" {
            return err("NOT_JAVA_PROFILE", tr!("Este perfil es de Bedrock Edition.", "This instance is Bedrock Edition."));
        }
        let operation = downloads::Operation::new(
            &tr!("Iniciando {}", "Starting {}", profile["name"].as_str().unwrap_or_default()),
            &subtitle(&profile),
            "game",
        );
        let progress = operation.handle();
        let report = move |stage: &str, percent: f64| progress.stage(stage, Some(percent));
        operation.close(game::launch(id, &report).await, "iniciado")?;
        profiles::broadcast();
        if settings::flag_at("/java/closeLauncherOnPlay") {
            let _ = window.minimize();
        }
        Ok(())
    }
    .await;
    LAUNCHING.store(false, Ordering::SeqCst);
    result
}

fn subtitle(profile: &Value) -> String {
    format!("{} {}", profile["java"]["versionId"].as_str().unwrap_or(""), profile["java"]["loader"].as_str().unwrap_or("")).trim().to_string()
}

fn changed<T>(value: T) -> T {
    profiles::broadcast();
    value
}

async fn handle(window: WebviewWindow, channel: &str, args: Vec<Value>) -> Result<Value> {
    let a = Args(args);
    let done = Value::Null;
    Ok(match channel {
        "app:bootstrap" => {
            let mut core = boot_core();
            core["profiles"] = json!(profiles::list());
            core["javaEnvironment"] = java::environment().await;
            core["bedrock"] = bedrock::status(false).await;
            core["curseforge"] = json!({ "configured": curseforge::configured() });
            core
        }
        "app:boot-core" => boot_core(),
        "window:minimize" => {
            let _ = window.minimize();
            done
        }
        "window:maximize" => {
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
            done
        }
        "window:close" => {
            let _ = window.close();
            done
        }
        "window:is-maximized" => json!(window.is_maximized().unwrap_or(false)),
        "shell:open-external" => {
            let url = a.text(0);
            let lower = url.to_lowercase();
            if !(lower.starts_with("http://") || lower.starts_with("https://")) {
                return err("INVALID_URL", tr!("Solo se pueden abrir enlaces http y https.", "Only http and https links can be opened."));
            }
            open::that_detached(&url).map_err(|e| AppError::new("OPEN_PATH_FAILED", e.to_string()))?;
            done
        }
        "shell:open-path" => {
            open_path(Path::new(&a.text(0)))?;
            done
        }
        "shell:show-item" => {
            let _ = std::process::Command::new("explorer.exe").arg("/select,").arg(a.text(0)).spawn();
            done
        }
        "dialog:directory" => pick_directory(&a.text(0), &a.text(1)).await,
        "dialog:files" => {
            let filters: Vec<(String, Vec<String>)> = a
                .value(1)
                .as_array()
                .into_iter()
                .flatten()
                .map(|f| {
                    let extensions = f["extensions"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string).collect();
                    (f["name"].as_str().unwrap_or("Files").to_string(), extensions)
                })
                .collect();
            let filters: Vec<(&str, Vec<String>)> = filters.iter().map(|(n, e)| (n.as_str(), e.clone())).collect();
            json!({ "paths": pick_files(&a.text(0), &filters, a.value(2) != false).await })
        }
        "fonts:list" => json!(fonts::list()),
        "fonts:import" => {
            let extensions = ["ttf", "otf", "woff", "woff2"].map(str::to_string).to_vec();
            match pick_files(&a.text(0), &[("Fonts", extensions)], false).await.first() {
                Some(path) => fonts::import(path)?,
                None => done,
            }
        }
        "fonts:read" => json!(fonts::read(&a.text(0))?),
        "fonts:remove" => {
            let id = a.text(0);
            fonts::remove(&id)?;
            if settings::str_at("/fontFamily").as_deref() == Some(id.as_str()) {
                settings::update(&json!({ "fontFamily": "pleton" }))?;
            }
            done
        }
        "app:logs" => logger::read(),

        "settings:update" => {
            let previous = settings::get();
            let next = settings::update(&a.value(0))?;
            downloads::set_concurrency(next["downloads"]["concurrency"].as_i64().unwrap_or(3));
            if next["java"]["defaultJavaPath"] != previous["java"]["defaultJavaPath"] {
                java::invalidate();
            }
            next
        }
        "settings:complete-onboarding" => settings::set("onboarded", json!(true)),
        "settings:reset" => {
            let next = settings::reset(&a.value(0));
            downloads::set_concurrency(next["downloads"]["concurrency"].as_i64().unwrap_or(3));
            java::invalidate();
            next
        }
        "settings:migrate-data" => {
            let root = a.text(0);
            tokio::task::spawn_blocking(move || migrate_data_root(&root))
                .await
                .map_err(|e| AppError::new("UNKNOWN", e.to_string()))??;
            settings::get()
        }

        "auth:begin-microsoft" => accounts::begin_microsoft().await?,
        "auth:cancel-microsoft" => {
            accounts::cancel_microsoft();
            done
        }
        "auth:add-offline" => accounts::add_offline(&a.text(0))?,
        "auth:list" => json!(accounts::list()),
        "auth:logout" => {
            accounts::logout()?;
            done
        }
        "auth:set-active" => accounts::set_active(&a.text(0))?,
        "auth:remove" => {
            accounts::remove(&a.text(0))?;
            done
        }

        "skins:profile" => accounts::skin_profile().await?,
        "skins:update" => accounts::update_skin(&a.value(0)).await?,
        "skins:catalog" => skins::catalog(&a.value(0)).await?,
        "skins:catalog-download" => skins::catalog_download(&a.text(0)).await?,
        "skins:read-texture" => skins::remote_texture(&a.text(0)).await?,

        "profiles:list" => json!(profiles::list()),
        "profiles:create" => changed(profiles::create(&a.value(0))?),
        "profiles:update" => changed(profiles::update(&a.text(0), &a.value(1))?),
        "profiles:delete" => {
            profiles::remove(&a.text(0))?;
            changed(done)
        }
        "profiles:duplicate" => changed(profiles::duplicate(&a.text(0))?),
        "profiles:import-folder" => changed(profiles::import_folder(&a.text(0))?),
        "profiles:content" => profiles::content(&a.text(0)).await?,
        "profiles:content-remove" => profiles::remove_content(&a.text(0), &a.text(1)).await?,
        "profiles:status" => install::status(&a.text(0)).await?,
        "profiles:prepare" => {
            let id = a.text(0);
            let profile = profiles::get(&id)?;
            if profile["edition"] != "java" {
                return err("NOT_JAVA_PROFILE", tr!("La preparación solo aplica a perfiles de Java Edition.", "Preparing only applies to Java Edition instances."));
            }
            let operation = downloads::Operation::new(
                &tr!("Preparando {}", "Preparing {}", profile["name"].as_str().unwrap_or_default()),
                &subtitle(&profile),
                "game",
            );
            let progress = operation.handle();
            let report = move |stage: &str, percent: f64| progress.stage(stage, Some(percent));
            changed(operation.close(install::prepare(&id, &report).await, "listo")?)
        }
        "profiles:open-folder" => {
            let mut dir = profiles::game_dir(&a.text(0))?;
            let sub = a.text(1);
            if !sub.is_empty() {
                const ALLOWED: [&str; 9] = ["mods", "config", "defaultconfigs", "saves", "datapacks", "resourcepacks", "shaderpacks", "logs", "screenshots"];
                if !ALLOWED.contains(&sub.as_str()) {
                    return err("INVALID_PROFILE_FOLDER", tr!("Carpeta de instancia no válida.", "Invalid instance folder."));
                }
                dir.push(sub);
                std::fs::create_dir_all(&dir)?;
            }
            open_path(&dir)?;
            done
        }
        "profiles:screenshots" => {
            let dir = profiles::game_dir(&a.text(0))?.join("screenshots");
            tokio::task::spawn_blocking(move || screenshots(&dir))
                .await
                .map_err(|e| AppError::new("UNKNOWN", e.to_string()))??
        }
        "profiles:read-log" => {
            let id = a.text(0);
            if profiles::get(&id)?["edition"] != "java" {
                json!({ "path": "", "content": "" })
            } else {
                let path = profiles::game_dir(&id)?.join("logs").join("latest.log");
                let bytes = std::fs::read(&path).unwrap_or_default();
                let tail = &bytes[bytes.len().saturating_sub(350_000)..];
                json!({ "path": path, "content": String::from_utf8_lossy(tail) })
            }
        }
        "profiles:set-default" => {
            let id = a.text(0);
            profiles::get(&id)?;
            settings::set("defaultProfileId", json!(id));
            done
        }

        "versions:java" => json!({
            "manifest": meta::manifest(a.flag(0)).await?,
            "installedVersions": meta::installed_ids(),
            "installedProfiles": versions_java_installed()
        }),
        "versions:loaders" => json!(install::loader_versions(&a.text(0), &a.text(1)).await?),
        "versions:loader-games" => json!(install::loader_games(&a.text(0)).await?),
        "versions:java-environment" => java::environment().await,
        "versions:install-runtime" => {
            let major = a.value(0).as_i64().unwrap_or(21);
            let operation = downloads::Operation::new(&tr!("Instalando Java {major}", "Installing Java {major}"), "Eclipse Temurin JRE", "runtime");
            let progress = operation.handle();
            let result = java::install(major, move |stage, received, total| {
                let percent = (total > 0).then(|| received as f64 / total as f64 * 100.0);
                progress.stage(stage, percent);
            })
            .await;
            operation.close(result, "instalado")?
        }

        "launch:java" => {
            launch_java(&a.text(0), &window).await?;
            done
        }
        "launch:stop" => {
            game::stop().await;
            bedrock::stop().await;
            done
        }
        "launch:state" => bedrock::game_state().unwrap_or_else(game::state),
        "launch:bedrock" => {
            if game::running() {
                return err("GAME_RUNNING", tr!("Minecraft ya se está iniciando o está en ejecución.", "Minecraft is already starting or running."));
            }
            if !accounts::has_microsoft() {
                return err("MICROSOFT_REQUIRED", tr!("Inicia sesión con una cuenta de Microsoft para jugar a Bedrock.", "Sign in with a Microsoft account to play Bedrock."));
            }
            bedrock::launch().await?;
            done
        }

        "app:update-check" => updater::check().await,
        "app:update-install" => updater::install()?,
        "app:update-status" => updater::status(),

        "profiles:import-modpack" => {
            let extensions = ["mrpack", "zip"].map(str::to_string).to_vec();
            let filters = [("Modpacks de Minecraft", extensions)];
            match pick_files("Importar modpack de Minecraft", &filters, false).await.first() {
                Some(path) => changed(modpack::install_local(path).await?),
                None => done,
            }
        }
        "share:export" => share::export(&a.text(0)).await?,
        "share:preview" => share::preview(&a.text(0)).await?,
        "share:install" => changed(share::install(&a.text(0)).await?),
        "profiles:external-launchers" => json!(launchers::list()),
        "profiles:external-instances" => json!(launchers::instances(&a.text(0))?),

        "bedrock:status" => bedrock::status(a.flag(0)).await,
        "bedrock:open-store" => {
            bedrock::open_store()?;
            done
        }
        "bedrock:open-content" => {
            bedrock::open_content().await?;
            done
        }
        "bedrock:import" => {
            let extensions = ["mcpack", "mcaddon", "mcworld", "zip"].map(str::to_string).to_vec();
            let filters = [("Contenido de Minecraft", extensions)];
            let files = pick_files("Importar contenido de Minecraft Bedrock", &filters, true).await;
            if files.is_empty() {
                json!({ "imported": 0, "cancelled": true, "message": tr!("Importación cancelada.", "Import cancelled.") })
            } else {
                let (imported, message) = bedrock::import(&files).await?;
                bedrock::refresh().await;
                json!({ "imported": imported, "cancelled": false, "message": message })
            }
        }
        "bedrock:install-direct" => {
            let files: Vec<PathBuf> = a.value(0).as_array().into_iter().flatten().filter_map(Value::as_str).map(PathBuf::from).collect();
            let (installed, message) = bedrock::import(&files).await?;
            bedrock::refresh().await;
            json!({ "installed": installed, "message": message })
        }
        "bedrock:delete-pack" => {
            bedrock::delete_pack(&a.text(0), &a.text(1)).await?;
            bedrock::refresh().await;
            done
        }
        "bedrock:packs" => bedrock::status(false).await["packs"].clone(),

        "content:search" => content::search(&a.value(0)).await?,
        "content:project" => content::project(&a.text(0), &a.text(1)).await?,
        "content:versions" => content::versions(&a.value(0)).await?,
        "content:install" => {
            let result = content::install(&a.value(0)).await?;
            events::emit(events::SETTINGS, settings::get());
            changed(result)
        }
        "content:install-modpack" => {
            let result = modpack::install(&a.value(0)).await?;
            events::emit(events::SETTINGS, settings::get());
            changed(result)
        }
        "content:favorites" => json!(content::favorites(a.value(0).as_str())),
        "content:toggle-favorite" => json!(content::toggle_favorite(&a.value(0), a.flag(1))?),
        "content:curseforge-status" => curseforge::status(false).await,
        "content:curseforge-save-key" => curseforge::save_key(&a.text(0)).await?,
        "content:curseforge-clear-key" => {
            curseforge::clear_key()?;
            done
        }
        "content:suggestions" => content::suggestions(&a.text(0), &a.text(1)).await,
        "content:installed" => content::installed(&a.text(0)).await?,
        "content:worlds" => json!(content::worlds(&a.text(0)).await?),
        "content:import-world" => content::import_world(&a.text(0), &a.text(1), a.flag(2))?,

        "mods:overview" => mods::overview(&a.text(0))?,
        "mods:toggle" => mods::toggle(&a.text(0), &a.text(1), a.flag(2))?,
        "mods:delete" => mods::delete(&a.text(0), &a.text(1))?,
        "mods:import" => {
            let id = a.text(0);
            let extensions = ["jar", "zip"].map(str::to_string).to_vec();
            let files = pick_files("Importar mods", &[("Mods de Minecraft", extensions)], true).await;
            if files.is_empty() {
                mods::overview(&id)?
            } else {
                mods::import(&id, &files)?
            }
        }
        "mods:open-folder" => {
            open_path(&mods::directory(&a.text(0))?)?;
            done
        }
        "mods:install-missing" => content::install_missing_mods(&a.text(0)).await?,

        "downloads:list" => json!(downloads::list()),
        "downloads:pause" => {
            downloads::pause(&a.text(0));
            done
        }
        "downloads:resume" | "downloads:retry" => {
            downloads::resume(&a.text(0));
            done
        }
        "downloads:cancel" => {
            downloads::cancel(&a.text(0));
            done
        }
        "downloads:clear-history" => {
            downloads::clear_history();
            done
        }

        "news:list" => json!(news::list(a.flag(0)).await),
        _ => return err("NOT_FOUND", tr!("Canal desconocido: {channel}", "Unknown channel: {channel}")),
    })
}
