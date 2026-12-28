//! Installed Java mods: jar metadata, enable/disable and dependency checks.
use crate::version_range;
use crate::error::{err, AppError, Result};
use crate::{icons, logger, paths, profiles, settings, util};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read, Seek};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

const SIDECAR: &str = ".pleton-index.json";
const BUILTIN: [&str; 11] = [
    "minecraft", "java", "fabricloader", "fabric-loader", "fabric_loader", "quilt_loader", "quiltloader", "forge", "neoforge",
    "minecraftforge", "javafml",
];
const METADATA: [&str; 6] = ["fabric.mod.json", "quilt.mod.json", "META-INF/mods.toml", "META-INF/neoforge.mods.toml", "mcmod.info", "META-INF/MANIFEST.MF"];

fn builtin(id: &str) -> bool {
    let id = id.to_lowercase();
    id == "lowcodefml" || BUILTIN.contains(&id.as_str())
}

#[derive(Default, Clone)]
struct Jar {
    name: String,
    mod_id: Option<String>,
    version: Option<String>,
    authors: Vec<String>,
    description: String,
    loader: &'static str,
    dependencies: Vec<(String, bool)>,
    /// Mod ids this one declares incompatible, with the version range that applies.
    breaks: Vec<(String, Value)>,
    provides: Vec<String>,
    icon_path: Option<String>,
    icon: Option<String>,
}

fn text(value: &Value) -> Option<String> {
    match value {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn authors(value: &Value) -> Vec<String> {
    match value {
        Value::Array(list) => list.iter().filter_map(|a| text(a).or_else(|| text(&a["name"]))).collect(),
        Value::String(s) => s.split(',').map(|a| a.trim().to_string()).filter(|a| !a.is_empty()).collect(),
        Value::Object(map) => map
            .iter()
            .map(|(name, role)| match role.as_str() {
                Some(role) if !role.is_empty() && role != "author" => format!("{name} ({role})"),
                _ => name.clone(),
            })
            .collect(),
        _ => Vec::new(),
    }
}

fn declared_icon(value: &Value) -> Option<String> {
    let found = match value {
        Value::String(s) => Some(s.clone()),
        Value::Object(map) => map
            .iter()
            .filter_map(|(size, path)| Some((size.parse::<i64>().unwrap_or(0), path.as_str()?.to_string())))
            .max_by_key(|(size, _)| *size)
            .map(|(_, path)| path),
        _ => None,
    };
    found.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn fallback(file_name: &str) -> (String, Option<String>) {
    static LOADER: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?i)[-_](fabric|forge|neoforge|quilt)([-_]?\d.*)?$").unwrap());
    static VERSION: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"[-_]v?(\d+(?:\.\d+)+[A-Za-z0-9+._-]*)$").unwrap());
    static EXTENSION: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?i)\.jar(\.disabled)?$").unwrap());
    let base = EXTENSION.replace(file_name, "").into_owned();
    let base = LOADER.replace(&base, "").into_owned();
    if let Some(found) = VERSION.captures(&base) {
        let start = found.get(0).map_or(0, |m| m.start());
        if start > 1 {
            let name = base[..start].trim_end_matches(['-', '_']).replace(['-', '_'], " ");
            return (name, Some(found[1].to_string()));
        }
    }
    (base.replace(['-', '_'], " "), None)
}

/// The subset of TOML used by mods.toml: tables with `key = value` lines.
fn toml_tables(source: &str) -> Vec<(String, HashMap<String, String>)> {
    let mut tables: Vec<(String, HashMap<String, String>)> = Vec::new();
    let lines: Vec<&str> = source.lines().collect();
    let mut index = 0;
    while index < lines.len() {
        let line = lines[index].trim();
        index += 1;
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            tables.push((line.trim_matches(['[', ']']).trim().to_string(), HashMap::new()));
            continue;
        }
        let Some(table) = tables.last_mut() else { continue };
        let Some((key, value)) = line.split_once('=') else { continue };
        let value = value.trim();
        let quote = ["'''", "\"\"\""].into_iter().find(|q| value.starts_with(q));
        let value = if let Some(quote) = quote {
            let mut collected = value[3..].to_string();
            if let Some(stripped) = collected.strip_suffix(quote) {
                collected = stripped.to_string();
            } else {
                while index < lines.len() {
                    let next = lines[index];
                    index += 1;
                    if let Some(stripped) = next.trim().strip_suffix(quote) {
                        collected.push('\n');
                        collected.push_str(stripped);
                        break;
                    }
                    collected.push('\n');
                    collected.push_str(next);
                }
            }
            collected
        } else if value.len() >= 2 && (value.starts_with('"') || value.starts_with('\'')) {
            let q = value.chars().next().unwrap_or('"');
            match value[1..].find(q) {
                Some(end) => value[1..=end].to_string(),
                None => value.to_string(),
            }
        } else {
            value.split(" #").next().unwrap_or("").trim().to_string()
        };
        table.1.insert(key.trim().to_string(), value.replace("\\n", "\n"));
    }
    tables
}

fn parse_forge(source: &str, loader: &'static str) -> Jar {
    let tables = toml_tables(source);
    let empty = HashMap::new();
    let first = tables
        .iter()
        .find(|(n, _)| n.eq_ignore_ascii_case("mods") || n.to_lowercase().starts_with("mods."))
        .map(|(_, v)| v)
        .unwrap_or(&empty);
    let mut jar = Jar {
        name: first.get("displayName").or(first.get("modId")).cloned().unwrap_or_else(|| "Mod".into()),
        mod_id: first.get("modId").cloned(),
        version: first.get("version").cloned(),
        authors: first.get("authors").or(first.get("authorList")).map(|a| authors(&json!(a))).unwrap_or_default(),
        description: first.get("description").cloned().unwrap_or_default(),
        loader,
        icon_path: tables.iter().find_map(|(_, v)| v.get("logoFile").cloned()).or_else(|| {
            // logoFile may also sit above the first table.
            source.lines().find_map(|l| l.trim().strip_prefix("logoFile")?.split('"').nth(1).map(str::to_string))
        }),
        ..Default::default()
    };
    for (name, values) in &tables {
        if !name.to_lowercase().starts_with("dependencies.") {
            continue;
        }
        let Some(id) = values.get("modId").map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) else { continue };
        let mandatory = !values.get("mandatory").is_some_and(|v| v.eq_ignore_ascii_case("false"));
        let kind = values.get("type").map(|s| s.to_lowercase()).unwrap_or_default();
        if kind == "incompatible" || kind == "discouraged" {
            jar.breaks.push((id, values.get("versionRange").map_or(Value::Null, |r| json!(r))));
        } else if !builtin(&id) {
            jar.dependencies.push((id, mandatory && kind != "optional"));
        }
    }
    jar
}

fn parse_metadata(file_name: &str, files: &HashMap<&str, Vec<u8>>) -> Jar {
    let parsed = |name: &str| files.get(name).and_then(|d| serde_json::from_str::<Value>(String::from_utf8_lossy(d).trim_start_matches('\u{feff}')).ok());
    let keys = |v: &Value| v.as_object().map(|o| o.keys().cloned().collect::<Vec<_>>()).unwrap_or_default();
    if let Some(entry) = parsed("fabric.mod.json") {
        return Jar {
            name: text(&entry["name"]).or_else(|| text(&entry["id"])).unwrap_or_else(|| "Mod".into()),
            mod_id: text(&entry["id"]),
            version: text(&entry["version"]),
            authors: authors(if entry["authors"].is_null() { &entry["contributors"] } else { &entry["authors"] }),
            description: text(&entry["description"]).unwrap_or_default(),
            loader: "fabric",
            dependencies: keys(&entry["depends"]).into_iter().filter(|id| !builtin(id)).map(|id| (id, true)).collect(),
            breaks: entry["breaks"].as_object().into_iter().flatten().map(|(id, range)| (id.clone(), range.clone())).collect(),
            provides: entry["provides"].as_array().into_iter().flatten().filter_map(text).collect(),
            icon_path: declared_icon(&entry["icon"]),
            icon: None,
        };
    }
    if let Some(entry) = parsed("quilt.mod.json").filter(|e| e["quilt_loader"].is_object()) {
        let loader = &entry["quilt_loader"];
        let meta = &loader["metadata"];
        let ids = |list: &Value| list.as_array().cloned().unwrap_or_default();
        return Jar {
            name: text(&meta["name"]).or_else(|| text(&loader["id"])).unwrap_or_else(|| "Mod".into()),
            mod_id: text(&loader["id"]),
            version: text(&loader["version"]),
            authors: authors(&meta["contributors"]),
            description: text(&meta["description"]).unwrap_or_default(),
            loader: "quilt",
            dependencies: ids(&loader["depends"])
                .iter()
                .filter_map(|d| Some((text(&d["id"])?, d["optional"] != true)))
                .filter(|(id, _)| !builtin(id))
                .collect(),
            breaks: ids(&loader["breaks"])
                .iter()
                .filter_map(|d| Some((text(d).or_else(|| text(&d["id"]))?, d["versions"].clone())))
                .collect(),
            icon_path: declared_icon(&meta["icon"]),
            ..Default::default()
        };
    }
    for (file, loader) in [("META-INF/neoforge.mods.toml", "neoforge"), ("META-INF/mods.toml", "forge")] {
        if let Some(data) = files.get(file) {
            return parse_forge(&String::from_utf8_lossy(data), loader);
        }
    }
    if let Some(entry) = parsed("mcmod.info") {
        if let Some(first) = entry.as_array().or_else(|| entry["modList"].as_array()).map(|l| l.first().cloned().unwrap_or_default()) {
            return Jar {
                name: text(&first["name"]).or_else(|| text(&first["modid"])).unwrap_or_else(|| "Mod".into()),
                mod_id: text(&first["modid"]),
                version: text(&first["version"]),
                authors: authors(if first["authorList"].is_null() { &first["authors"] } else { &first["authorList"] }),
                description: text(&first["description"]).unwrap_or_default(),
                loader: "forge",
                icon_path: text(&first["logoFile"]),
                ..Default::default()
            };
        }
    }
    let (mut name, mut version) = fallback(file_name);
    if let Some(data) = files.get("META-INF/MANIFEST.MF") {
        let manifest = String::from_utf8_lossy(data).replace("\r\n ", "").replace("\n ", "");
        let value = |key: &str| manifest.lines().find_map(|l| l.strip_prefix(key).map(|v| v.trim().to_string())).filter(|v| !v.is_empty());
        name = value("Implementation-Title:").unwrap_or(name);
        version = value("Implementation-Version:").or(version);
    }
    Jar { name, version, loader: "unknown", ..Default::default() }
}

fn entry_bytes<R: Read + Seek>(zip: &mut zip::ZipArchive<R>, name: &str, limit: u64) -> Option<Vec<u8>> {
    let entry = zip.by_name(name).ok()?;
    if entry.size() > limit {
        return None;
    }
    let mut out = Vec::new();
    entry.take(limit + 1).read_to_end(&mut out).ok()?;
    (out.len() as u64 <= limit).then_some(out)
}

fn icon_priority(path: &str, mod_id: Option<&str>) -> u8 {
    static NAME: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"^(?:mod[_-]?)?(?:icon|logo)(?:[_-]?\d+)?\.(?:png|jpe?g|webp|gif)$").unwrap());
    let name = path.rsplit('/').next().unwrap_or("");
    if !NAME.is_match(name) && name != "pack.png" {
        return 0;
    }
    if mod_id.is_some_and(|id| path.starts_with(&format!("assets/{}/", id.to_lowercase()))) {
        return 3;
    }
    if !path.contains('/') {
        return if name == "pack.png" { 1 } else { 2 };
    }
    0
}

/// Reads only metadata and icon entries, even from large jars.
fn read_jar(path: &Path, file_name: &str) -> Option<Jar> {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(path).ok()?).ok()?;
    let mut files = HashMap::new();
    for name in METADATA {
        if let Some(data) = entry_bytes(&mut zip, name, 512 * 1024) {
            files.insert(name, data);
        }
    }
    let mut jar = parse_metadata(file_name, &files);
    let names: Vec<String> = zip.file_names().filter_map(|n| n.ok()).map(|n| n.into_owned()).filter(|n| !n.ends_with('/')).collect();
    let normal = |n: &str| n.replace('\\', "/").trim_start_matches(['.', '/']).to_lowercase();
    for name in &names {
        let lower = normal(name);
        if !(lower.starts_with("meta-inf/jars/") && lower.ends_with(".jar")) {
            continue;
        }
        let Some(bytes) = entry_bytes(&mut zip, name, 16 * 1024 * 1024) else { continue };
        let Ok(mut nested) = zip::ZipArchive::new(Cursor::new(bytes)) else { continue };
        for meta in ["fabric.mod.json", "quilt.mod.json"] {
            let Some(value) = entry_bytes(&mut nested, meta, 512 * 1024).and_then(|d| serde_json::from_slice::<Value>(&d).ok()) else { continue };
            let entry = if meta == "quilt.mod.json" { &value["quilt_loader"] } else { &value };
            jar.provides.extend(text(&entry["id"]));
            jar.provides.extend(entry["provides"].as_array().into_iter().flatten().filter_map(|p| text(p).or_else(|| text(&p["id"]))));
        }
    }
    let declared = jar.icon_path.as_deref().map(normal);
    let mut candidates: Vec<(u8, &String)> = names
        .iter()
        .map(|n| {
            let lower = normal(n);
            let priority = if declared.as_deref() == Some(lower.as_str()) { 4 } else { icon_priority(&lower, jar.mod_id.as_deref()) };
            (priority, n)
        })
        .filter(|(p, _)| *p > 0)
        .collect();
    candidates.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(b.1)));
    for (_, name) in candidates.into_iter().take(5) {
        if let Some(bytes) = entry_bytes(&mut zip, name, 2 * 1024 * 1024) {
            if let Some(url) = icons::image_data_url(&bytes) {
                jar.icon = Some(url);
                break;
            }
        }
    }
    Some(jar)
}

static JARS: LazyLock<Mutex<HashMap<PathBuf, (String, Jar)>>> = LazyLock::new(Default::default);

fn cached_jar(path: &Path, file_name: &str, signature: String) -> Jar {
    if let Some((stored, jar)) = JARS.lock().unwrap().get(path) {
        if *stored == signature {
            return jar.clone();
        }
    }
    let jar = read_jar(path, file_name).unwrap_or_else(|| {
        let (name, version) = fallback(file_name);
        Jar { name, version, loader: "unknown", ..Default::default() }
    });
    let mut cache = JARS.lock().unwrap();
    if cache.len() > 600 {
        cache.clear();
    }
    cache.insert(path.to_path_buf(), (signature, jar.clone()));
    jar
}

fn java_profile(id: &str) -> Result<Value> {
    let profile = profiles::get(id)?;
    if profile["edition"] != "java" || !profile["java"].is_object() {
        return err("NOT_JAVA_PROFILE", tr!("Los mods solo están disponibles para perfiles de Java Edition.", "Mods are only available for Java Edition instances."));
    }
    Ok(profile)
}

pub fn directory(id: &str) -> Result<PathBuf> {
    java_profile(id)?;
    let dir = paths::profile_game_dir(&settings::data_root(), id).join("mods");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub fn sidecar(dir: &Path) -> Value {
    let value: Value = util::read_json(&dir.join(SIDECAR));
    if value.is_object() { value } else { json!({}) }
}

pub fn write_sidecar(dir: &Path, value: &Value) -> Result<()> {
    util::write_json(&dir.join(SIDECAR), value)
}

fn queue_icon(id: &str) {
    if profiles::read_raw(id).is_some_and(|p| p["edition"] == "java" && !p["icon"].is_string()) {
        icons::queue(settings::data_root(), id.to_string());
    }
}

fn incompatibility(loader: &str, hint: &str) -> Value {
    if hint == "unknown" || loader == "vanilla" || hint == loader || (loader == "quilt" && hint == "fabric") {
        return Value::Null;
    }
    json!(match (loader, hint) {
        ("forge", "neoforge") => tr!("Este mod es para NeoForge; este perfil usa Forge.", "This mod is for NeoForge; this instance uses Forge.").to_string(),
        ("neoforge", "forge") => tr!("Este mod es para Forge; este perfil usa NeoForge.", "This mod is for Forge; this instance uses NeoForge.").to_string(),
        _ => tr!("Este mod es para {hint}; este perfil usa {loader}.", "This mod is for {hint}; this instance uses {loader}."),
    })
}

#[derive(Default)]
struct Installed {
    ids: HashSet<String>,
    projects: HashSet<String>,
    titles: HashSet<String>,
}

impl Installed {
    fn has(&self, id: &str, project: Option<&str>, title: Option<&str>) -> bool {
        builtin(id)
            || self.ids.contains(id)
            || (id.to_lowercase().starts_with("fabric-api") && self.ids.contains("fabric-api"))
            || project.is_some_and(|p| self.projects.contains(p))
            || title.is_some_and(|t| self.titles.contains(&util::slugify(t)))
    }
}

pub fn overview(id: &str) -> Result<Value> {
    let profile = java_profile(id)?;
    let loader = profile["java"]["loader"].as_str().unwrap_or("vanilla").to_string();
    let dir = directory(id)?;
    let saved = sidecar(&dir);
    let mut names: Vec<String> = util::entries(&dir)
        .into_iter()
        .filter(|(n, is_dir)| {
            let lower = n.to_lowercase();
            !is_dir && !n.starts_with('.') && (lower.ends_with(".jar") || lower.ends_with(".jar.disabled"))
        })
        .map(|(n, _)| n)
        .collect();
    names.sort_by_key(|n| n.to_lowercase());

    let mut installed = Installed::default();
    let mut mods = Vec::new();
    let mut jars = Vec::new();
    let mut by_id: HashMap<String, (String, Option<String>)> = HashMap::new();
    for file_name in names {
        let path = dir.join(&file_name);
        let Ok(info) = std::fs::metadata(&path) else { continue };
        let modified = util::modified_ms(&path);
        let jar = cached_jar(&path, &file_name, format!("{}:{modified}", info.len()));
        let entry = &saved[&file_name];
        let enabled = !file_name.to_lowercase().ends_with(".disabled");
        let name = entry["title"].as_str().map(str::to_string).unwrap_or_else(|| jar.name.clone());
        let meta = if entry.is_object() {
            let mut meta = entry.clone();
            if let Some(o) = meta.as_object_mut() {
                o.remove("fileName");
                o.remove("recordedAt");
            }
            meta
        } else {
            Value::Null
        };
        mods.push(json!({
            "fileName": file_name, "enabled": enabled, "sizeBytes": info.len(), "modifiedAt": modified,
            "name": name, "iconDataUrl": jar.icon, "modId": jar.mod_id,
            "version": entry["versionNumber"].as_str().map(str::to_string).or_else(|| jar.version.clone()),
            "authors": jar.authors, "description": jar.description, "loaderHint": jar.loader,
            "incompatibility": if enabled { incompatibility(&loader, jar.loader) } else { Value::Null },
            "meta": meta
        }));
        if enabled {
            if let Some(mod_id) = &jar.mod_id {
                installed.ids.insert(mod_id.clone());
                by_id.insert(mod_id.clone(), (name.clone(), jar.version.clone()));
            }
            installed.ids.extend(jar.provides.iter().cloned());
            if let Some(project) = entry["projectId"].as_str() {
                installed.projects.insert(project.to_string());
            }
            installed.titles.insert(util::slugify(&name));
        }
        jars.push(jar);
    }

    let mut missing = Vec::new();
    let mut seen = HashSet::new();
    for (item, jar) in mods.iter_mut().zip(&jars) {
        let dependencies: Vec<Value> = jar
            .dependencies
            .iter()
            .map(|(id, mandatory)| json!({ "id": id, "mandatory": mandatory, "installed": installed.has(id, None, None) }))
            .collect();
        item["dependencies"] = json!(dependencies);
        if item["enabled"] != true {
            continue;
        }
        let file_name = item["fileName"].as_str().unwrap_or("").to_string();
        let name = item["name"].clone();
        for (dependency, mandatory) in &jar.dependencies {
            if *mandatory && !installed.has(dependency, None, None) && seen.insert(format!("{file_name}:{dependency}")) {
                missing.push(json!({ "modName": name, "dependencyId": dependency, "mandatory": true }));
            }
        }
        for requirement in saved[&file_name]["requiredDependencies"].as_array().into_iter().flatten() {
            let project = requirement["projectId"].as_str();
            let title = requirement["title"].as_str();
            if project.is_none() && title.is_none() {
                continue;
            }
            let slug = util::slugify(title.unwrap_or(""));
            if !installed.has(&slug, project, title) && seen.insert(format!("{file_name}:project:{}", project.or(title).unwrap_or(""))) {
                let dependency = title.map(str::to_string).unwrap_or_else(|| format!("curseforge:{}", project.unwrap_or("")));
                missing.push(json!({ "modName": name, "dependencyId": dependency, "mandatory": true }));
            }
        }
    }

    let mut conflicts = Vec::new();
    let mut pairs = HashSet::new();
    let mut add = |a: &str, b: &str| {
        let mut key = [a.to_string(), b.to_string()];
        key.sort();
        if a != b && pairs.insert(key.join("|")) {
            conflicts.push(json!({ "a": a, "b": b, "reason": tr!("Declarado incompatible por el autor del mod.", "Declared incompatible by the mod author.") }));
        }
    };
    for (item, jar) in mods.iter().zip(&jars) {
        if item["enabled"] != true {
            continue;
        }
        let name = item["name"].as_str().unwrap_or("");
        for (target, range) in &jar.breaks {
            if let Some((other, version)) = by_id.get(target) {
                if version_range::matches(version.as_deref(), range) {
                    add(name, other);
                }
            }
        }
        for target in saved[item["fileName"].as_str().unwrap_or("")]["incompatible"].as_array().into_iter().flatten() {
            let other = mods.iter().find(|c| {
                c["enabled"] == true
                    // Modrinth may name the one version it clashes with.
                    && target["versionId"].as_str().is_none_or(|v| c["meta"]["versionId"] == v)
                    && (target["projectId"].as_str().is_some_and(|p| c["meta"]["projectId"] == p)
                        || target["title"].as_str().is_some_and(|t| util::slugify(c["name"].as_str().unwrap_or("")) == util::slugify(t)))
            });
            if let Some(other) = other {
                add(name, other["name"].as_str().unwrap_or(""));
            }
        }
    }

    Ok(json!({ "mods": mods, "missingDependencies": missing, "incompatibilities": conflicts, "modsPath": dir, "loader": loader }))
}

fn checked(dir: &Path, file_name: &str) -> Result<PathBuf> {
    if file_name.is_empty() || util::safe_file_name(file_name, "") != file_name {
        return err("INVALID_MOD", tr!("Nombre de mod inválido.", "Invalid mod name."));
    }
    Ok(dir.join(file_name))
}

pub fn toggle(id: &str, file_name: &str, enabled: bool) -> Result<Value> {
    let dir = directory(id)?;
    let current = checked(&dir, file_name)?;
    if !current.exists() {
        return err("MOD_NOT_FOUND", tr!("El mod ya no existe en la carpeta mods.", "The mod is no longer in the mods folder."));
    }
    let disabled = file_name.to_lowercase().ends_with(".disabled");
    if enabled != !disabled {
        let target = if enabled { file_name[..file_name.len() - ".disabled".len()].to_string() } else { format!("{file_name}.disabled") };
        if dir.join(&target).exists() {
            return err("MOD_CONFLICT", tr!("Ya existe un archivo con ese nombre.", "A file with that name already exists."));
        }
        std::fs::rename(&current, dir.join(&target))?;
        let mut saved = sidecar(&dir);
        if let Some(entry) = saved.as_object_mut().and_then(|o| o.remove(file_name)) {
            saved[&target] = entry;
            write_sidecar(&dir, &saved)?;
        }
        queue_icon(id);
    }
    overview(id)
}

pub fn delete(id: &str, file_name: &str) -> Result<Value> {
    let dir = directory(id)?;
    let target = checked(&dir, file_name)?;
    util::remove_path(&target)?;
    let mut saved = sidecar(&dir);
    if saved.as_object_mut().and_then(|o| o.remove(file_name)).is_some() {
        write_sidecar(&dir, &saved)?;
    }
    queue_icon(id);
    overview(id)
}

pub fn import(id: &str, sources: &[PathBuf]) -> Result<Value> {
    let dir = directory(id)?;
    for source in sources {
        let name = source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if !name.to_lowercase().ends_with(".jar") {
            continue;
        }
        let name = util::safe_file_name(&name, "mod.jar");
        let mut destination = dir.join(&name);
        if destination.exists() {
            destination = dir.join(format!("{}-{}.jar", &name[..name.len() - 4], &util::uuid()[..6]));
        }
        std::fs::copy(source, destination).map_err(|e| {
            logger::warn(&format!("Could not import mod: {e}"));
            AppError::from(e)
        })?;
    }
    queue_icon(id);
    overview(id)
}

pub fn record(id: &str, file_name: &str, meta: Value) -> Result<()> {
    let dir = directory(id)?;
    let mut saved = sidecar(&dir);
    let mut entry = if saved[file_name].is_object() { saved[file_name].clone() } else { json!({}) };
    for (key, value) in meta.as_object().into_iter().flatten() {
        entry[key] = value.clone();
    }
    entry["fileName"] = json!(file_name);
    entry["recordedAt"] = json!(util::now_ms());
    saved[file_name] = entry;
    write_sidecar(&dir, &saved)?;
    queue_icon(id);
    Ok(())
}
