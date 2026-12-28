//! Offline profiles and Microsoft sign-in (device code, Xbox Live, Minecraft services).
//! accounts.json only holds public metadata; tokens live in an encrypted cache.
use crate::error::{err, AppError, Result};
use crate::{events, http, logger, paths, secure, settings, skins, util};
use md5::Digest;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

const CLIENT_ID: &str = "00000000402b5328";
const SCOPE: &str = "service::user.auth.xboxlive.com::MBI_SSL";

static ACCOUNTS: Mutex<Vec<Value>> = Mutex::new(Vec::new());
static PENDING: AtomicBool = AtomicBool::new(false);
/// Bumped on cancel so a running login stops.
static GENERATION: AtomicU64 = AtomicU64::new(0);

pub struct Session {
    pub name: String,
    pub uuid: String,
    pub access_token: String,
    pub user_type: &'static str,
    pub xuid: Option<String>,
}

fn cache_file() -> PathBuf {
    paths::auth_cache_dir().join("minecraft-rust.bin")
}

/// Token caches written by the Electron build (same OAuth client and scope).
const LEGACY_CACHES: [&str; 2] = ["sisu.bin", "live.bin"];

fn read_encrypted(path: &std::path::Path) -> Option<Value> {
    let bytes = std::fs::read(path).ok()?;
    serde_json::from_str(&secure::decrypt(&bytes).ok()?).ok()
}

fn read_cache() -> Value {
    if let Some(value) = read_encrypted(&cache_file()) {
        return value;
    }
    // First run after updating from Electron: keep the user signed in with its refresh token.
    for name in LEGACY_CACHES {
        let old = read_encrypted(&paths::auth_cache_dir().join(name));
        if let Some(token) = old.as_ref().and_then(|v| v["token"]["refresh_token"].as_str()) {
            return json!({ "refreshToken": token });
        }
    }
    Value::Null
}

fn write_cache(value: &Value) {
    let result = secure::encrypt(&value.to_string()).and_then(|b| util::write_atomic(&cache_file(), &b));
    if let Err(e) = result {
        logger::warn(&format!("Microsoft session kept in memory only: {e}"));
    }
}

fn clear_cache() {
    let _ = std::fs::remove_file(cache_file());
    for name in LEGACY_CACHES {
        let _ = std::fs::remove_file(paths::auth_cache_dir().join(name));
    }
}

pub fn offline_uuid(name: &str) -> String {
    util::hex(&md5::Md5::digest(format!("OfflinePlayer:{name}").as_bytes()))
}

pub fn init() {
    let data: Value = util::read_json(&paths::accounts_file());
    let accounts: Vec<Value> = data["accounts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|a| a["id"].is_string() && a["name"].is_string() && matches!(a["type"].as_str(), Some("microsoft" | "offline")))
        .cloned()
        .collect();
    let active = settings::str_at("/activeAccountId");
    if active.is_some_and(|id| !accounts.iter().any(|a| a["id"] == id.as_str())) {
        let next = accounts.iter().find(|a| a["type"] == "offline").map(|a| a["id"].clone()).unwrap_or(Value::Null);
        settings::set("activeAccountId", next);
    }
    if !accounts.iter().any(|a| a["type"] == "microsoft") {
        clear_cache();
    }
    *ACCOUNTS.lock().unwrap() = accounts;
}

fn persist(accounts: &[Value]) -> Result<()> {
    util::write_json(&paths::accounts_file(), &json!({ "version": 1, "accounts": accounts }))
}

pub fn list() -> Vec<Value> {
    ACCOUNTS.lock().unwrap().clone()
}

pub fn active() -> Value {
    let id = settings::str_at("/activeAccountId");
    list().into_iter().find(|a| a["id"].as_str() == id.as_deref()).unwrap_or(Value::Null)
}

pub fn pending() -> bool {
    PENDING.load(Ordering::Relaxed)
}

pub fn has_microsoft() -> bool {
    list().iter().any(|a| a["type"] == "microsoft")
}

fn set_active_id(id: Value) {
    settings::set("activeAccountId", id);
    events::emit(events::AUTH_STATE, active());
}

pub fn add_offline(name: &str) -> Result<Value> {
    let name = name.trim();
    if !(3..=16).contains(&name.len()) || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return err("INVALID_USERNAME", tr!("El nombre debe tener de 3 a 16 caracteres: letras, números o guiones bajos.", "Username must be 3-16 characters using letters, numbers or underscores."));
    }
    let existing = list().into_iter().find(|a| {
        a["type"] == "offline" && a["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name))
    });
    if let Some(account) = existing {
        set_active_id(account["id"].clone());
        return Ok(account);
    }
    let now = util::now_iso();
    let account = json!({
        "id": format!("offline_{}", util::uuid()), "type": "offline", "name": name,
        "uuid": offline_uuid(name), "licensed": false, "createdAt": now, "lastUsedAt": now
    });
    {
        let mut accounts = ACCOUNTS.lock().unwrap();
        accounts.insert(0, account.clone());
        persist(&accounts)?;
    }
    set_active_id(account["id"].clone());
    Ok(account)
}

pub fn set_active(id: &str) -> Result<Value> {
    let account = {
        let mut accounts = ACCOUNTS.lock().unwrap();
        let Some(entry) = accounts.iter_mut().find(|a| a["id"] == id) else {
            return err("ACCOUNT_NOT_FOUND", tr!("No se encontró la cuenta.", "Account not found."));
        };
        entry["lastUsedAt"] = json!(util::now_iso());
        let account = entry.clone();
        persist(&accounts)?;
        account
    };
    set_active_id(account["id"].clone());
    Ok(account)
}

pub fn logout() -> Result<()> {
    clear_cache();
    let next = {
        let mut accounts = ACCOUNTS.lock().unwrap();
        accounts.retain(|a| a["type"] != "microsoft");
        persist(&accounts)?;
        accounts.iter().find(|a| a["type"] == "offline").map(|a| a["id"].clone()).unwrap_or(Value::Null)
    };
    set_active_id(next);
    Ok(())
}

pub fn remove(id: &str) -> Result<()> {
    let next = {
        let mut accounts = ACCOUNTS.lock().unwrap();
        let Some(kind) = accounts.iter().find(|a| a["id"] == id).map(|a| a["type"].clone()) else { return Ok(()) };
        if kind == "microsoft" {
            clear_cache();
            accounts.retain(|a| a["type"] != "microsoft");
        } else {
            accounts.retain(|a| a["id"] != id);
        }
        persist(&accounts)?;
        accounts.iter().find(|a| a["type"] == "offline").or(accounts.first()).map(|a| a["id"].clone()).unwrap_or(Value::Null)
    };
    if settings::str_at("/activeAccountId").as_deref() == Some(id) {
        set_active_id(next);
    } else {
        events::emit(events::AUTH_STATE, active());
    }
    Ok(())
}

async fn form(url: &str, fields: &[(&str, &str)]) -> Result<(bool, Value)> {
    let response = http::CLIENT.post(url).form(fields).timeout(Duration::from_secs(30)).send().await?;
    let ok = response.status().is_success();
    Ok((ok, response.json().await.unwrap_or_default()))
}

async fn post(url: &str, body: Value) -> Result<(u16, Value)> {
    let response = http::CLIENT.post(url).header("Accept", "application/json").json(&body).timeout(Duration::from_secs(30)).send().await?;
    let status = response.status().as_u16();
    Ok((status, response.json().await.unwrap_or_default()))
}

fn xbox_error(body: &Value) -> AppError {
    match body["XErr"].as_i64() {
        Some(2148916233) => AppError::new("MSA_NO_XBOX", tr!("Esta cuenta de Microsoft no tiene perfil de Xbox. Créalo en xbox.com y vuelve a intentarlo.", "This Microsoft account has no Xbox profile. Create one at xbox.com and try again.")),
        Some(2148916235) => AppError::new("MSA_REGION", tr!("Xbox Live no está disponible en la región de esta cuenta.", "Xbox Live is not available in this account region.")),
        Some(2148916238) => AppError::new("MSA_CHILD", tr!("Es una cuenta infantil. Primero un adulto debe añadirla a un grupo familiar de Microsoft.", "This is a child account. An adult must add it to a Microsoft Family group first.")),
        _ => AppError::new("MSA_LOGIN_FAILED", tr!("Xbox Live rechazó el inicio de sesión.", "Xbox Live rejected the sign-in.")),
    }
}

async fn xsts(user_token: &str, relying_party: &str) -> Result<(String, Value)> {
    let (status, body) = post(
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        json!({ "Properties": { "SandboxId": "RETAIL", "UserTokens": [user_token] }, "RelyingParty": relying_party, "TokenType": "JWT" }),
    )
    .await?;
    match body["Token"].as_str() {
        Some(token) if status == 200 => Ok((token.to_string(), body["DisplayClaims"]["xui"][0].clone())),
        _ => Err(xbox_error(&body)),
    }
}

/// Exchanges a Microsoft access token for a Minecraft one: (token, lifetime, xuid).
async fn minecraft_token(msa_token: &str) -> Result<(String, i64, Option<String>)> {
    let mut user_token = None;
    for ticket in [msa_token.to_string(), format!("t={msa_token}")] {
        let (_, body) = post(
            "https://user.auth.xboxlive.com/user/authenticate",
            json!({
                "Properties": { "AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com", "RpsTicket": ticket },
                "RelyingParty": "http://auth.xboxlive.com", "TokenType": "JWT"
            }),
        )
        .await?;
        user_token = body["Token"].as_str().map(str::to_string);
        if user_token.is_some() {
            break;
        }
    }
    let user_token = user_token.ok_or_else(|| AppError::new("MSA_LOGIN_FAILED", tr!("Xbox Live rechazó el inicio de sesión.", "Xbox Live rejected the sign-in.")))?;
    let (token, claims) = xsts(&user_token, "rp://api.minecraftservices.com/").await?;
    let hash = claims["uhs"].as_str().unwrap_or_default();
    let (status, body) = post(
        "https://api.minecraftservices.com/authentication/login_with_xbox",
        json!({ "identityToken": format!("XBL3.0 x={hash};{token}") }),
    )
    .await?;
    let Some(access) = body["access_token"].as_str() else {
        return err("MSA_LOGIN_FAILED", tr!("Los servicios de Minecraft rechazaron el inicio de sesión (HTTP {status}).", "Minecraft services rejected the sign-in (HTTP {status})."));
    };
    let xuid = xsts(&user_token, "http://xboxlive.com").await.ok().and_then(|(_, c)| c["xid"].as_str().map(str::to_string));
    Ok((access.to_string(), body["expires_in"].as_i64().unwrap_or(3600), xuid))
}

async fn minecraft_profile(token: &str) -> Result<Value> {
    let response = http::CLIENT.get("https://api.minecraftservices.com/minecraft/profile").bearer_auth(token).send().await?;
    if response.status().as_u16() == 404 {
        return err("MSA_NO_JAVA", tr!("Esta cuenta de Microsoft no tiene Minecraft: Java Edition. Hace falta una licencia válida.", "This Microsoft account does not own Minecraft: Java Edition. A valid Java Edition licence is required."));
    }
    Ok(response.error_for_status()?.json().await?)
}

fn open_login_page(uri: &str, code: &str) {
    let url = reqwest::Url::parse_with_params(uri, [("otc", code)])
        .map(|u| u.to_string())
        .unwrap_or_else(|_| format!("https://microsoft.com/link?otc={code}"));
    if let Err(e) = open::that(url) {
        logger::warn(&format!("Could not open the Microsoft sign-in page: {e}"));
    }
}

async fn device_login(generation: u64) -> Result<Value> {
    let cancelled = || GENERATION.load(Ordering::Relaxed) != generation;
    let cancel = || err("AUTH_CANCELLED", tr!("Se canceló el inicio de sesión de Microsoft.", "Microsoft sign-in was cancelled."));
    let (ok, device) = form(
        "https://login.live.com/oauth20_connect.srf",
        &[("client_id", CLIENT_ID), ("scope", SCOPE), ("response_type", "device_code")],
    )
    .await?;
    let (Some(user_code), Some(device_code), Some(uri), true) =
        (device["user_code"].as_str(), device["device_code"].as_str(), device["verification_uri"].as_str(), ok)
    else {
        return err("MSA_LOGIN_FAILED", tr!("Microsoft no entregó un código de inicio de sesión.", "Microsoft did not issue a sign-in code."));
    };
    if cancelled() {
        return cancel();
    }
    let expires = device["expires_in"].as_u64().unwrap_or(900);
    events::emit(events::DEVICE_CODE, json!({
        "userCode": user_code, "verificationUri": uri, "expiresIn": expires,
        "message": format!("{uri} {user_code}")
    }));
    open_login_page(uri, user_code);
    let mut interval = device["interval"].as_u64().unwrap_or(5).max(1);
    let started = std::time::Instant::now();
    while started.elapsed().as_secs() < expires {
        for _ in 0..interval * 4 {
            tokio::time::sleep(Duration::from_millis(250)).await;
            if cancelled() {
                return cancel();
            }
        }
        let (_, body) = form(
            "https://login.live.com/oauth20_token.srf",
            &[("client_id", CLIENT_ID), ("device_code", device_code), ("grant_type", "urn:ietf:params:oauth:grant-type:device_code")],
        )
        .await?;
        if body["access_token"].is_string() {
            return Ok(body);
        }
        match body["error"].as_str() {
            Some("authorization_pending") => {}
            Some("slow_down") => interval += 5,
            Some(other) => return err("MSA_LOGIN_FAILED", tr!("Falló el inicio de sesión de Microsoft: {other}", "Microsoft sign-in failed: {other}")),
            None => return err("MSA_LOGIN_FAILED", tr!("Falló el inicio de sesión de Microsoft.", "Microsoft sign-in failed.")),
        }
    }
    err("MSA_LOGIN_FAILED", tr!("El código de inicio de sesión caducó. Vuelve a intentarlo.", "The sign-in code expired. Try again."))
}

fn store_tokens(msa: &Value, token: &str, lifetime: i64, xuid: &Option<String>) {
    write_cache(&json!({
        "refreshToken": msa["refresh_token"], "accessToken": token,
        "expiresAt": util::now_ms() + lifetime * 1000, "xuid": xuid
    }));
}

async fn complete_login(generation: u64) -> Result<Value> {
    let msa = device_login(generation).await?;
    let (token, lifetime, xuid) = minecraft_token(msa["access_token"].as_str().unwrap_or_default()).await?;
    let profile = minecraft_profile(&token).await?;
    if GENERATION.load(Ordering::Relaxed) != generation {
        return err("AUTH_CANCELLED", tr!("Se canceló el inicio de sesión de Microsoft.", "Microsoft sign-in was cancelled."));
    }
    let (Some(uuid), Some(name)) = (profile["id"].as_str(), profile["name"].as_str()) else {
        return err("MSA_NO_JAVA", tr!("Esta cuenta de Microsoft no tiene Minecraft: Java Edition.", "This Microsoft account does not own Minecraft: Java Edition."));
    };
    store_tokens(&msa, &token, lifetime, &xuid);
    let skin = skins::read_profile(&profile).unwrap_or_default();
    let account = {
        let mut accounts = ACCOUNTS.lock().unwrap();
        let mut account = accounts
            .iter()
            .find(|a| a["type"] == "microsoft" && a["uuid"] == uuid)
            .cloned()
            .unwrap_or_else(|| json!({ "id": format!("msa_{uuid}"), "type": "microsoft", "createdAt": util::now_iso() }));
        account["name"] = json!(name);
        account["uuid"] = json!(uuid);
        account["licensed"] = json!(true);
        account["xuid"] = json!(xuid);
        account["skinUrl"] = skin["skinUrl"].clone();
        account["skinVariant"] = skin["variant"].clone();
        account["lastUsedAt"] = json!(util::now_iso());
        // One live Microsoft session at a time.
        accounts.retain(|a| a["type"] != "microsoft");
        accounts.insert(0, account.clone());
        persist(&accounts)?;
        account
    };
    set_active_id(account["id"].clone());
    logger::info("Microsoft login completed");
    Ok(account)
}

pub async fn begin_microsoft() -> Result<Value> {
    if PENDING.swap(true, Ordering::SeqCst) {
        return err("AUTH_PENDING", tr!("Ya hay un inicio de sesión de Microsoft en curso.", "A Microsoft sign-in is already in progress."));
    }
    clear_cache();
    let result = complete_login(GENERATION.load(Ordering::Relaxed)).await;
    PENDING.store(false, Ordering::SeqCst);
    result
}

pub fn cancel_microsoft() {
    GENERATION.fetch_add(1, Ordering::Relaxed);
}

fn expired() -> AppError {
    AppError::new("MSA_SESSION_EXPIRED", tr!("La sesión de Microsoft caducó. Vuelve a iniciar sesión para continuar.", "The Microsoft session has expired. Sign in again to continue."))
}

/// A valid Minecraft token for the signed-in account, refreshing it when needed.
async fn access_token() -> Result<(String, Option<String>)> {
    let cache = read_cache();
    let xuid = cache["xuid"].as_str().map(str::to_string);
    if let Some(token) = cache["accessToken"].as_str() {
        if cache["expiresAt"].as_i64().unwrap_or(0) > util::now_ms() + 300_000 {
            return Ok((token.to_string(), xuid));
        }
    }
    let refresh = cache["refreshToken"].as_str().ok_or_else(expired)?;
    let (ok, msa) = form(
        "https://login.live.com/oauth20_token.srf",
        &[("client_id", CLIENT_ID), ("refresh_token", refresh), ("grant_type", "refresh_token"), ("scope", SCOPE)],
    )
    .await?;
    if !ok {
        clear_cache();
        return Err(expired());
    }
    let (token, lifetime, new_xuid) = minecraft_token(msa["access_token"].as_str().ok_or_else(expired)?).await?;
    let xuid = new_xuid.or(xuid);
    store_tokens(&msa, &token, lifetime, &xuid);
    Ok((token, xuid))
}

fn skin_account() -> Result<Value> {
    let account = active();
    if account["type"] != "microsoft" {
        return err("SKIN_ACCOUNT_REQUIRED", tr!("Inicia sesión con una cuenta de Microsoft que tenga Minecraft: Java Edition para cambiar la skin.", "Sign in with a Microsoft account that owns Minecraft: Java Edition to change your skin."));
    }
    Ok(account)
}

fn apply_skin(id: &Value, profile: &Value) {
    let mut accounts = ACCOUNTS.lock().unwrap();
    let Some(account) = accounts.iter_mut().find(|a| &a["id"] == id) else { return };
    let before = account.clone();
    account["name"] = profile["name"].clone();
    account["skinUrl"] = profile["skinUrl"].clone();
    account["skinVariant"] = profile["variant"].clone();
    if *account != before {
        let _ = persist(&accounts);
        drop(accounts);
        events::emit(events::AUTH_STATE, active());
    }
}

pub async fn skin_profile() -> Result<Value> {
    let account = skin_account()?;
    let (token, _) = access_token().await?;
    let profile = skins::fetch_profile(&token).await?;
    apply_skin(&account["id"], &profile);
    Ok(profile)
}

pub async fn update_skin(input: &Value) -> Result<Value> {
    let account = skin_account()?;
    let (token, _) = access_token().await?;
    let profile = skins::upload(&token, input).await?;
    apply_skin(&account["id"], &profile);
    Ok(profile)
}

pub async fn launch_session() -> Result<Session> {
    let account = active();
    let name = account["name"].as_str().map(str::to_string);
    let Some(name) = name else {
        return err("NO_ACCOUNT", tr!("Elige una cuenta antes de abrir Minecraft.", "Select an account before launching Minecraft."));
    };
    if account["type"] == "offline" {
        let uuid = account["uuid"].as_str().map(str::to_string).unwrap_or_else(|| offline_uuid(&name));
        return Ok(Session { name, uuid, access_token: util::uuid().replace('-', ""), user_type: "legacy", xuid: None });
    }
    let (token, xuid) = access_token().await?;
    let profile = minecraft_profile(&token).await?;
    let (Some(uuid), Some(name)) = (profile["id"].as_str(), profile["name"].as_str()) else {
        return err("MSA_NO_JAVA", tr!("Esta cuenta ya no tiene acceso a Minecraft: Java Edition.", "This account no longer has access to Minecraft: Java Edition."));
    };
    Ok(Session { name: name.to_string(), uuid: uuid.to_string(), access_token: token, user_type: "msa", xuid })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_electron_session() {
        let dir = std::env::temp_dir().join(format!("pleton-test-{}", util::uuid()));
        std::env::set_var("PLETON_CONFIG_DIR", &dir);
        let old = paths::auth_cache_dir().join("sisu.bin");
        let data = secure::encrypt(r#"{"token":{"refresh_token":"abc"}}"#).unwrap();
        util::write_atomic(&old, &data).unwrap();
        assert_eq!(read_cache()["refreshToken"], "abc");
        clear_cache();
        assert!(!old.exists() && read_cache().is_null());
        let _ = std::fs::remove_dir_all(dir);
    }
}
