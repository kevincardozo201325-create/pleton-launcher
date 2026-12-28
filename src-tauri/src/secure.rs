//! Secret storage compatible with Electron's safeStorage: an AES-256-GCM key kept
//! in "Local State", itself protected with DPAPI. Keys saved by the old build
//! stay readable.
use crate::error::{err, AppError, Result};
use crate::{paths, util};
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::sync::OnceLock;
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

fn dpapi(data: &[u8], protect: bool) -> Result<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
    // SAFETY: both blobs live for the whole call; the output buffer is copied and freed below.
    let ok = unsafe {
        if protect {
            CryptProtectData(&input, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        }
    };
    if ok == 0 {
        return err("ENCRYPTION_UNAVAILABLE", tr!("Windows no pudo proteger los datos.", "Windows could not protect the data."));
    }
    // SAFETY: DPAPI returned a buffer of cbData bytes allocated with LocalAlloc.
    let bytes = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe { LocalFree(output.pbData.cast()) };
    Ok(bytes)
}

fn load_key() -> Result<[u8; 32]> {
    let path = paths::config_dir().join("Local State");
    let mut state: Value = util::read_json_opt(&path).unwrap_or_else(|| json!({}));
    let stored = state["os_crypt"]["encrypted_key"]
        .as_str()
        .and_then(|s| B64.decode(s).ok())
        .filter(|raw| raw.starts_with(b"DPAPI"))
        .and_then(|raw| dpapi(&raw[5..], false).ok())
        .and_then(|key| <[u8; 32]>::try_from(key).ok());
    if let Some(key) = stored {
        return Ok(key);
    }
    let key: [u8; 32] = rand::random();
    let mut raw = b"DPAPI".to_vec();
    raw.extend(dpapi(&key, true)?);
    state["os_crypt"]["encrypted_key"] = json!(B64.encode(raw));
    util::write_json(&path, &state)?;
    Ok(key)
}

fn cipher() -> Result<Aes256Gcm> {
    static KEY: OnceLock<[u8; 32]> = OnceLock::new();
    let key = match KEY.get() {
        Some(k) => *k,
        None => *KEY.get_or_init(|| load_key().unwrap_or([0; 32])),
    };
    if key == [0; 32] {
        return err("ENCRYPTION_UNAVAILABLE", tr!("Windows no pudo proteger los datos.", "Windows could not protect the data."));
    }
    Ok(Aes256Gcm::new(&Key::<Aes256Gcm>::from(key)))
}

pub fn available() -> bool {
    cipher().is_ok()
}

pub fn encrypt(text: &str) -> Result<Vec<u8>> {
    let nonce: [u8; 12] = rand::random();
    let sealed = cipher()?
        .encrypt(&Nonce::from(nonce), text.as_bytes())
        .map_err(|_| AppError::new("ENCRYPTION_UNAVAILABLE", tr!("No se pudieron cifrar los datos.", "Could not encrypt the data.")))?;
    let mut out = b"v10".to_vec();
    out.extend(nonce);
    out.extend(sealed);
    Ok(out)
}

pub fn decrypt(data: &[u8]) -> Result<String> {
    let bytes = if data.len() > 15 && data.starts_with(b"v10") {
        let nonce: [u8; 12] = data[3..15].try_into().unwrap_or_default();
        cipher()?
            .decrypt(&Nonce::from(nonce), &data[15..])
            .map_err(|_| AppError::new("ENCRYPTION_UNAVAILABLE", tr!("No se pudieron descifrar los datos.", "Could not decrypt the data.")))?
    } else {
        dpapi(data, false)?
    };
    String::from_utf8(bytes).map_err(|_| AppError::new("ENCRYPTION_UNAVAILABLE", tr!("Los datos guardados están dañados.", "Stored data is damaged.")))
}

static SECRETS: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn read_secrets() -> Value {
    std::fs::read(paths::secrets_file())
        .ok()
        .and_then(|bytes| decrypt(&bytes).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}))
}

pub fn get_secret(name: &str) -> Option<String> {
    let _guard = SECRETS.lock().unwrap();
    read_secrets()[name].as_str().map(str::to_string)
}

/// Pass `None` to delete the secret.
pub fn set_secret(name: &str, value: Option<&str>) -> Result<()> {
    let _guard = SECRETS.lock().unwrap();
    let mut data = read_secrets();
    match value {
        Some(v) => data[name] = json!(v),
        None => {
            if data.as_object_mut().and_then(|o| o.remove(name)).is_none() {
                return Ok(());
            }
        }
    }
    util::write_atomic(&paths::secrets_file(), &encrypt(&data.to_string())?)
}
