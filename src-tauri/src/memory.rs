//! Automatic memory for a Java instance.

use std::path::Path;

const STEP_MB: i64 = 512;

/// What the instance wants: the version sets the base and each block of mods adds to it.
fn wanted(version_id: &str, mods: usize) -> (i64, i64) {
    let mut parts = version_id.split(['.', '-']).map(|p| p.parse::<i64>().ok());
    let base = match (parts.next().flatten(), parts.next().flatten()) {
        (Some(1), Some(minor)) if minor < 13 => 2048,
        (Some(1), Some(minor)) if minor < 18 => 2560,
        _ => 3072,
    };
    let extra = match mods {
        0 => 0,
        1..=40 => 1024,
        41..=100 => 1536,
        _ => 2560,
    };
    (base, base + extra)
}

/// Windows keeps 2.5 GB, or a quarter of the machine. Free memory lowers the figure,
/// but never under the base of the version: less than that does not start the game well.
pub fn pick(version_id: &str, mods: usize, total_mb: i64, free_mb: i64) -> i64 {
    let (base, want) = wanted(version_id, mods);
    let ceiling = (total_mb - (total_mb / 4).max(2560)).max(1024);
    let comfortable = (free_mb + STEP_MB).max(base);
    let value = want.min(ceiling).min(comfortable);
    (value / STEP_MB * STEP_MB).max(1024)
}

pub fn automatic(game_dir: &Path, version_id: &str) -> i64 {
    let mods = std::fs::read_dir(game_dir.join("mods"))
        .map(|entries| entries.flatten().filter(|e| e.file_name().to_string_lossy().ends_with(".jar")).count())
        .unwrap_or(0);
    let mb = |bytes: u64| (bytes / (1024 * 1024)) as i64;
    let (total, free) = sysinfo::System::new()
        .map(|mut machine| {
            machine.refresh_memory();
            (mb(machine.total_memory()), mb(machine.available_memory()))
        })
        .unwrap_or((8192, 4096));
    pick(version_id, mods, total, free)
}

#[cfg(test)]
mod tests {
    use super::pick;

    #[test]
    fn follows_version_mods_and_machine() {
        // 8 GB machine with room to spare.
        assert_eq!(pick("1.21.11", 67, 8138, 4500), 4608);
        assert_eq!(pick("1.8.9", 0, 8138, 4500), 2048);
        assert_eq!(pick("26.4.1", 200, 8138, 7000), 5120);
        // Little free memory lowers it, but not under the base.
        assert_eq!(pick("1.21.11", 67, 8138, 3000), 3072);
        assert_eq!(pick("1.21.11", 67, 8138, 500), 3072);
        // A small machine keeps room for Windows.
        assert_eq!(pick("1.21.1", 10, 4096, 2000), 1536);
        assert_eq!(pick("1.21.1", 300, 32768, 20000), 5632);
    }
}
