//! Minecraft skin validation, Mojang skin API and the online skin catalogue.
use crate::error::{err, AppError, Result};
use crate::{http, logger};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};

const PROFILE: &str = "https://api.minecraftservices.com/minecraft/profile";
const SKINS: &str = "https://api.minecraftservices.com/minecraft/profile/skins";
const CATALOG: &str = "https://mosaicary.com/api/skins";
const MAX_SKIN_BYTES: usize = 512 * 1024;

/// The active skin of a Minecraft profile response.
pub fn read_profile(raw: &Value) -> Option<Value> {
    let id = raw["id"].as_str().filter(|s| !s.is_empty())?;
    let name = raw["name"].as_str().filter(|s| !s.is_empty())?;
    let skins = raw["skins"].as_array().cloned().unwrap_or_default();
    let active = skins
        .iter()
        .find(|s| s["state"].as_str().is_some_and(|v| v.eq_ignore_ascii_case("ACTIVE")))
        .or(skins.first());
    let url = active.and_then(|s| s["url"].as_str()).map(|u| u.trim().replacen("http://textures.", "https://textures.", 1));
    let variant = url.as_ref().map(|_| {
        let slim = active.and_then(|s| s["variant"].as_str()).is_some_and(|v| v.eq_ignore_ascii_case("slim"));
        if slim { "slim" } else { "classic" }
    });
    Some(json!({ "id": id, "name": name, "skinUrl": url, "variant": variant }))
}

/// (width, height) of a PNG of at least one full header.
fn png_size(data: &[u8]) -> Option<(u32, u32)> {
    if data.len() < 33 || !data.starts_with(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || &data[12..16] != b"IHDR" {
        return None;
    }
    let at = |i: usize| u32::from_be_bytes(data[i..i + 4].try_into().unwrap_or_default());
    Some((at(16), at(20)))
}

fn file_value(data: &[u8], legacy_ok: bool) -> Result<Value> {
    if data.len() > MAX_SKIN_BYTES {
        return err("SKIN_FILE_TOO_LARGE", tr!("El archivo de skin es demasiado grande.", "The skin file is too large."));
    }
    let Some((width, height)) = png_size(data) else {
        return err("SKIN_FILE_INVALID", tr!("El archivo de skin no es un PNG válido.", "The skin file is not a valid PNG."));
    };
    if width != 64 || !(height == 64 || (legacy_ok && height == 32)) {
        return err("SKIN_DIMENSIONS_INVALID", tr!("Las skins deben medir 64x64 o 64x32 píxeles.", "Skins must be 64x64 or 64x32 pixels."));
    }
    Ok(json!({ "dataBase64": B64.encode(data), "width": width, "height": height, "sizeBytes": data.len() }))
}

async fn check(response: reqwest::Response, upload: bool) -> Result<reqwest::Response> {
    let status = response.status().as_u16();
    if response.status().is_success() {
        return Ok(response);
    }
    let body: Value = response.json().await.unwrap_or_default();
    let message = body["errorMessage"].as_str().or(body["error"].as_str()).unwrap_or_default().to_string();
    logger::warn(&format!("Minecraft skin request failed with {status}: {message}"));
    Err(match status {
        401 => AppError::new("MSA_SESSION_EXPIRED", tr!("La sesión de Microsoft caducó. Vuelve a iniciar sesión para continuar.", "The Microsoft session has expired. Sign in again to continue.")),
        429 => AppError::new("SKIN_RATE_LIMITED", tr!("Minecraft limitó los cambios de skin. Espera unos minutos y vuelve a intentarlo.", "Minecraft limited skin changes. Wait a few minutes and try again.")),
        403 | 404 if !upload => AppError::new("MSA_NO_JAVA", tr!("Esta cuenta ya no tiene acceso a Minecraft: Java Edition.", "This account no longer has access to Minecraft: Java Edition.")),
        _ if upload => AppError::new("SKIN_UPLOAD_FAILED", tr!("Minecraft rechazó la skin o no pudo guardarla.", "Minecraft rejected or could not save the skin.")),
        _ => AppError::new("SKIN_PROFILE_FAILED", tr!("No se pudo cargar el perfil de Minecraft.", "Could not load the Minecraft profile.")),
    })
}

pub async fn fetch_profile(token: &str) -> Result<Value> {
    let response = http::CLIENT.get(PROFILE).bearer_auth(token).timeout(std::time::Duration::from_secs(30)).send().await?;
    let body: Value = check(response, false).await?.json().await?;
    read_profile(&body).ok_or_else(|| AppError::new("SKIN_PROFILE_FAILED", tr!("Minecraft devolvió un perfil no válido.", "Minecraft returned an invalid profile response.")))
}

pub async fn upload(token: &str, input: &Value) -> Result<Value> {
    let variant = input["variant"].as_str().unwrap_or_default().to_string();
    if variant != "classic" && variant != "slim" {
        return err("SKIN_UPLOAD_FAILED", tr!("El modelo de skin elegido no es válido.", "The selected skin model is not valid."));
    }
    let encoded = input["dataBase64"].as_str().unwrap_or_default().trim_start_matches("data:image/png;base64,");
    let data = B64.decode(encoded.split_whitespace().collect::<String>())
        .map_err(|_| AppError::new("SKIN_FILE_INVALID", tr!("El archivo de skin no es un PNG válido.", "The skin file is not a valid PNG.")))?;
    file_value(&data, true)?;
    let part = reqwest::multipart::Part::bytes(data).file_name("skin.png").mime_str("image/png")?;
    let form = reqwest::multipart::Form::new().text("variant", variant).part("file", part);
    let response = http::CLIENT.post(SKINS).bearer_auth(token).multipart(form).send().await?;
    let body: Value = check(response, true).await?.json().await.unwrap_or_default();
    match read_profile(&body) {
        Some(profile) => Ok(profile),
        None => fetch_profile(token).await,
    }
}

pub async fn catalog(query: &Value) -> Result<Value> {
    let per = query["per"].as_i64().unwrap_or(24).clamp(1, 48).to_string();
    let page = query["page"].as_i64().unwrap_or(1).max(1).to_string();
    let sort = match query["sort"].as_str() {
        Some(s @ ("new" | "downloads")) => s,
        _ => "popular",
    };
    let mut params = vec![("per", per), ("page", page), ("size", "64".into()), ("sort", sort.into()), ("from", "pleton".into())];
    if let Some(q) = query["query"].as_str().map(str::trim).filter(|q| !q.is_empty()) {
        params.push(("q", q.chars().take(80).collect()));
    }
    for (key, allowed) in [("arms", &["classic", "slim"][..]), ("category", &["girls", "boys", "characters", "creatures"][..])] {
        if let Some(v) = query[key].as_str().filter(|v| allowed.contains(v)) {
            params.push((key, v.to_string()));
        }
    }
    let url = reqwest::Url::parse_with_params(CATALOG, &params).map_err(|e| AppError::new("NETWORK", e.to_string()))?;
    let raw = http::json(url.as_str(), &[], None, 15).await?;
    let text = |v: &Value| v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
    let items: Vec<Value> = raw["skins"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|e| {
            let id = text(&e["id"]).filter(|i| valid_catalog_id(i))?;
            if e["width"].as_i64() != Some(64) || e["height"].as_i64() != Some(64) {
                return None;
            }
            Some(json!({
                "id": id, "name": text(&e["name"])?, "by": text(&e["by"]), "picture": text(&e["picture"])?,
                "arms": if e["arms"] == "slim" { "slim" } else { "classic" },
                "license": text(&e["license"]), "page": text(&e["page"])
            }))
        })
        .collect();
    let number = |v: &Value, d: i64| v.as_i64().unwrap_or(d).max(0);
    Ok(json!({
        "page": number(&raw["page"], 1).max(1), "pages": number(&raw["pages"], 1).max(1),
        "total": number(&raw["total"], items.len() as i64), "items": items,
        "credit": { "text": "Catalogue by Mosaicary", "url": "https://mosaicary.com/skins?from=pleton" }
    }))
}

fn valid_catalog_id(id: &str) -> bool {
    id.len() == 12 && id.chars().all(|c| c.is_ascii_alphanumeric())
}

pub async fn catalog_download(id: &str) -> Result<Value> {
    if !valid_catalog_id(id) {
        return err("SKIN_FILE_INVALID", tr!("El identificador de la skin no es válido.", "The skin id is not valid."));
    }
    let data = http::get_bytes(&format!("{CATALOG}/{id}.png?from=pleton"), MAX_SKIN_BYTES).await?;
    file_value(&data, false)
}

pub async fn remote_texture(url: &str) -> Result<Value> {
    let parsed = reqwest::Url::parse(url).map_err(|_| AppError::new("INVALID_URL", tr!("La dirección de la skin no es válida.", "The skin URL is not valid.")))?;
    if parsed.scheme() != "https" || parsed.host_str() != Some("textures.minecraft.net") {
        return err("INVALID_URL", tr!("Solo se pueden leer texturas de skin de Minecraft.", "Only Minecraft skin textures can be read."));
    }
    file_value(&http::get_bytes(parsed.as_str(), MAX_SKIN_BYTES).await?, true)
}
