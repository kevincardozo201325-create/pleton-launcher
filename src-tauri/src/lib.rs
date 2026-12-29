/// A message for the user in the language chosen in Settings.
macro_rules! tr {
    ($es:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if crate::settings::english() { format!($en $(, $arg)*) } else { format!($es $(, $arg)*) }
    };
}

mod accounts;
mod archive;
mod bedrock;
mod cache;
mod content;
mod curseforge;
mod diagnose;
mod downloads;
mod error;
mod events;
mod fonts;
mod game;
mod http;
mod icons;
mod install;
mod ipc;
mod java;
mod launchers;
mod logger;
mod memory;
mod meta;
mod modpack;
mod modrinth;
mod mods;
mod nbt;
mod news;
mod paths;
mod process;
mod profiles;
mod secure;
mod settings;
mod share;
mod skins;
mod updater;
mod util;
mod version_range;

use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const UI_SCALE_BASE_WIDTH: f64 = 2800.0;
const UI_SCALE_MAX: f64 = 1.75;

/// Keeps controls a comfortable size on ultrawide and very large monitors.
fn sync_zoom(window: &WebviewWindow) {
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    let zoom = (size.width as f64 / scale / UI_SCALE_BASE_WIDTH).clamp(1.0, UI_SCALE_MAX);
    let _ = window.set_zoom((zoom * 100.0).round() / 100.0);
}

fn create_window(app: &tauri::App) -> tauri::Result<()> {
    let light = settings::str_at("/theme").as_deref() == Some("light");
    let color = if light { (0xf2, 0xf4, 0xf2) } else { (0x0d, 0x0e, 0x11) };
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("PLETON")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1100.0, 700.0)
        .decorations(false)
        .background_color(tauri::window::Color(color.0, color.1, color.2, 255))
        // HTML drag and drop (skins) only works with the native handler off.
        .disable_drag_drop_handler()
        .center()
        .on_navigation(|url| {
            let local = matches!(url.host_str(), Some("tauri.localhost" | "localhost"));
            local || !matches!(url.scheme(), "http" | "https")
        })
        .build()?;
    sync_zoom(&window);
    let handle = window.clone();
    let maximized = std::sync::atomic::AtomicBool::new(false);
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Resized(_) = event {
            sync_zoom(&handle);
            let now = handle.is_maximized().unwrap_or(false);
            if maximized.swap(now, std::sync::atomic::Ordering::Relaxed) != now {
                events::emit(events::WINDOW_MAXIMIZED, now);
            }
        }
    });
    Ok(())
}

pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![ipc::pleton])
        .setup(|app| {
            events::init(app.handle().clone());
            logger::init();
            settings::init();
            accounts::init();
            downloads::init(settings::get()["downloads"]["concurrency"].as_i64().unwrap_or(3));
            create_window(app)?;
            tauri::async_runtime::spawn(async {
                java::environment().await;
                bedrock::status(false).await;
                news::list(false).await;
            });
            // Automatic update checks: shortly after start, then every six hours.
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(std::time::Duration::from_secs(4)).await;
                loop {
                    if settings::flag_at("/updates/enabled") {
                        updater::check().await;
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(6 * 3600)).await;
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(e) = result {
        logger::error(&format!("PLETON failed to start: {e}"));
        rfd::MessageDialog::new()
            .set_title("PLETON")
            .set_description(tr!("No se pudo iniciar la aplicación.\n\n{e}", "The app could not start.\n\n{e}"))
            .show();
    }
}
