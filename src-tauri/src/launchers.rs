//! Finds instances of other launchers so they can be imported.
use crate::error::{err, Result};
use crate::util;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

struct Launcher {
    id: &'static str,
    name: &'static str,
    roots: Vec<PathBuf>,
    markers: Vec<PathBuf>,
}

fn definitions() -> Vec<Launcher> {
    let env = |name: &str| PathBuf::from(std::env::var_os(name).unwrap_or_default());
    let (roaming, local, user) = (env("APPDATA"), env("LOCALAPPDATA"), env("USERPROFILE"));
    let both = |a: &str| vec![roaming.join(a), local.join(a)];
    let under = |dirs: &[&str], child: &str| dirs.iter().flat_map(|d| both(d)).map(|p| p.join(child)).collect::<Vec<_>>();
    let all = |dirs: &[&str]| dirs.iter().flat_map(|d| both(d)).collect::<Vec<_>>();
    let entry = |id, name, roots, markers| Launcher { id, name, roots, markers };
    vec![
        entry(
            "kindyr",
            "Kindyr Launcher",
            [under(&["com.kindyr.launcher", "KindyrLauncher"], "instances"), vec![local.join("KindyrLauncher/data/instances")]].concat(),
            vec![local.join("KindyrLauncher/kindyr-prototype-app.exe"), local.join("Programs/Kindyr Launcher/Kindyr Launcher.exe"), roaming.join("com.kindyr.launcher")],
        ),
        entry(
            "minecraft",
            "Minecraft Launcher",
            vec![roaming.join(".minecraft")],
            vec![roaming.join(".minecraft/launcher_profiles.json"), roaming.join(".minecraft/launcher_accounts.json")],
        ),
        entry("modrinth", "Modrinth App", under(&["ModrinthApp", "com.modrinth.theseus"], "profiles"), all(&["ModrinthApp", "com.modrinth.theseus"])),
        entry(
            "curseforge",
            "CurseForge",
            [vec![user.join("curseforge/minecraft/Instances")], under(&["CurseForge"], "Instances")].concat(),
            [vec![user.join("curseforge/minecraft")], all(&["CurseForge"])].concat(),
        ),
        entry("prism", "Prism Launcher", under(&["PrismLauncher"], "instances"), all(&["PrismLauncher"])),
        entry("multimc", "MultiMC", under(&["MultiMC"], "instances"), all(&["MultiMC"])),
        entry(
            "gdlauncher",
            "GDLauncher",
            [vec![roaming.join("gdlauncher_next/instances")], under(&["GDLauncher"], "instances")].concat(),
            [vec![roaming.join("gdlauncher_next")], all(&["GDLauncher"])].concat(),
        ),
        entry("atlauncher", "ATLauncher", under(&["ATLauncher"], "instances"), all(&["ATLauncher"])),
        entry(
            "technic",
            "Technic Launcher",
            [vec![roaming.join(".technic/modpacks")], under(&["Technic"], "modpacks")].concat(),
            [vec![roaming.join(".technic")], all(&["Technic"])].concat(),
        ),
    ]
}

fn has_import_data(path: &Path) -> bool {
    let game = if path.join(".minecraft").is_dir() { path.join(".minecraft") } else { path.to_path_buf() };
    let names: Vec<String> = util::entries(&game).into_iter().map(|(n, _)| n.to_lowercase()).collect();
    let has = |wanted: &[&str]| wanted.iter().any(|w| names.iter().any(|n| n == w));
    (has(&["instance.json"]) && path.join("minecraft").is_dir())
        || has(&["modrinth.index.json", "minecraftinstance.json", "manifest.json", "mmc-pack.json"])
        || has(&["mods", "saves", "resourcepacks", "shaderpacks", "versions"])
}

fn add(list: &mut Vec<Value>, path: &Path, name: Option<&str>) {
    let text = path.to_string_lossy().into_owned();
    if !path.is_dir() || !has_import_data(path) || list.iter().any(|e| e["path"].as_str().is_some_and(|p| p.eq_ignore_ascii_case(&text))) {
        return;
    }
    let folder = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let manifest: Value = util::read_json(&path.join("instance.json"));
    let name = manifest["name"].as_str().map(str::trim).filter(|n| !n.is_empty()).or(name).unwrap_or(&folder);
    list.push(json!({ "id": text, "name": name, "path": text }));
}

fn scan(root: &Path, list: &mut Vec<Value>, depth: u8) {
    if !root.is_dir() || depth > 2 {
        return;
    }
    if has_import_data(root) {
        return add(list, root, None);
    }
    for (name, is_dir) in util::entries(root) {
        if !is_dir || name.starts_with('.') {
            continue;
        }
        let path = root.join(&name);
        if has_import_data(&path) {
            add(list, &path, None);
        } else if depth < 2 && ["instances", "profiles", "minecraft", "data"].contains(&name.to_lowercase().as_str()) {
            scan(&path, list, depth + 1);
        }
    }
}

fn found(launcher: &Launcher) -> Vec<Value> {
    let mut list = Vec::new();
    if launcher.id == "minecraft" {
        let root = &launcher.roots[0];
        add(&mut list, root, Some("Minecraft (carpeta principal)"));
        let profiles: Value = util::read_json(&root.join("launcher_profiles.json"));
        for profile in profiles["profiles"].as_object().into_iter().flat_map(|o| o.values()) {
            if let Some(dir) = profile["gameDir"].as_str() {
                add(&mut list, &root.join(dir), profile["name"].as_str().filter(|n| !n.is_empty()));
            }
        }
        return list;
    }
    for root in &launcher.roots {
        scan(root, &mut list, 0);
    }
    list.sort_by_key(|e| e["name"].as_str().unwrap_or("").to_lowercase());
    list
}

pub fn list() -> Vec<Value> {
    definitions()
        .iter()
        .map(|l| {
            let instances = found(l);
            let installed = !instances.is_empty() || l.markers.iter().any(|m| m.exists());
            json!({ "id": l.id, "name": l.name, "installed": installed, "instances": instances })
        })
        .collect()
}

pub fn instances(id: &str) -> Result<Vec<Value>> {
    match definitions().iter().find(|l| l.id == id) {
        Some(launcher) => Ok(found(launcher)),
        None => err("UNKNOWN", tr!("Launcher externo no reconocido.", "Unknown external launcher.")),
    }
}
