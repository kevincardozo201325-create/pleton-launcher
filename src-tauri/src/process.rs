//! Child processes that never flash a console window.
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

/// (success, stdout, stderr), or None when the program cannot run in time.
pub async fn capture(program: impl AsRef<std::ffi::OsStr>, args: &[&str], timeout_secs: u64) -> Option<(bool, String, String)> {
    let child = command(program).args(args).stdin(Stdio::null()).kill_on_drop(true).output();
    let output = tokio::time::timeout(Duration::from_secs(timeout_secs), child).await.ok()?.ok()?;
    Some((
        output.status.success(),
        String::from_utf8_lossy(&output.stdout).into_owned(),
        String::from_utf8_lossy(&output.stderr).into_owned(),
    ))
}

pub async fn kill_tree(pid: u32) {
    let _ = capture("taskkill", &["/pid", &pid.to_string(), "/T", "/F"], 6).await;
}
