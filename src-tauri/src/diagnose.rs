//! Reads the last lines of a crashed game and names the likely cause.
use serde_json::{json, Value};

fn found(code: &str, detail: Vec<String>) -> Option<Value> {
    Some(json!({ "code": code, "detail": detail }))
}

/// Text between the first pair of quotes after `marker`.
fn quoted(line: &str, marker: &str) -> Option<String> {
    let rest = &line[line.find(marker)? + marker.len()..];
    let start = rest.find('\'')? + 1;
    let end = rest[start..].find('\'')?;
    Some(rest[start..start + end].to_string())
}

fn missing_dependencies(lines: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in lines {
        // Fabric: "- Mod 'Sodium Extra' (sodium-extra) 1.0 requires any version of sodium, which is missing!"
        let fabric = line.contains("which is missing").then(|| {
            let rest = line.split(" of ").last()?;
            let name = rest.split(", which is missing").next()?.trim();
            Some(quoted(name, "mod").unwrap_or_else(|| name.to_string()))
        });
        // Forge: "Mod ID: 'geckolib', Requested by: 'alexsmobs', Expected range: ..."
        let forge = line.contains("Requested by:").then(|| quoted(line, "Mod ID:"));
        if let Some(name) = fabric.flatten().or(forge.flatten()) {
            if !out.contains(&name) && out.len() < 8 {
                out.push(name);
            }
        }
    }
    out
}

pub fn analyze(lines: &[String]) -> Option<Value> {
    let has = |needle: &str| lines.iter().any(|l| l.contains(needle));
    if has("java.lang.OutOfMemoryError") {
        return found("memory", vec![]);
    }
    if has("Could not reserve enough space") || has("Invalid maximum heap size") {
        return found("memoryReserve", vec![]);
    }
    if has("UnsupportedClassVersionError") || has("compiled by a more recent version of the Java Runtime") {
        return found("javaVersion", vec![]);
    }
    let missing = missing_dependencies(lines);
    if !missing.is_empty() {
        return found("missingDependency", missing);
    }
    if has("Found duplicate mods") || has("Duplicate mods found") || has("DuplicateModsFoundException") {
        return found("duplicateMods", vec![]);
    }
    if has("GLFW error 65542") || has("Pixel format not accelerated") || has("does not appear to support OpenGL") || has("GLFW error 65543") {
        return found("graphics", vec![]);
    }
    if let Some(line) = lines.iter().find(|l| l.contains("Mixin apply for mod ") || l.contains("Mixin apply failed")) {
        let name = line.split("Mixin apply for mod ").nth(1).and_then(|r| r.split_whitespace().next());
        return found("modConflict", name.map(str::to_string).into_iter().collect());
    }
    if has("Incompatible mods found") || has("Incompatible mod set") || has("Missing or unsupported mandatory dependencies") {
        return found("incompatibleMods", vec![]);
    }
    if has("EXCEPTION_ACCESS_VIOLATION") {
        return found("graphics", vec![]);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(text: &str) -> Option<Value> {
        analyze(&text.lines().map(str::to_string).collect::<Vec<_>>())
    }

    #[test]
    fn names_the_missing_fabric_mod() {
        let log = "Incompatible mods found!\n - Mod 'Sodium Extra' (sodium-extra) 0.6 requires any version of sodium, which is missing!";
        assert_eq!(run(log).unwrap(), json!({ "code": "missingDependency", "detail": ["sodium"] }));
    }

    #[test]
    fn names_the_missing_forge_mod() {
        let log = "Missing or unsupported mandatory dependencies:\n\tMod ID: 'geckolib', Requested by: 'alexsmobs', Expected range: '[4,)', Actual version: '[MISSING]'";
        assert_eq!(run(log).unwrap()["detail"], json!(["geckolib"]));
    }

    #[test]
    fn recognises_common_crashes() {
        for (log, code) in [
            ("java.lang.OutOfMemoryError: Java heap space", "memory"),
            ("Error occurred during initialization of VM\nCould not reserve enough space for 8388608KB object heap", "memoryReserve"),
            ("java.lang.UnsupportedClassVersionError: x", "javaVersion"),
            ("GLFW error 65542: WGL: The driver does not appear to support OpenGL", "graphics"),
            ("Found duplicate mods:", "duplicateMods"),
            ("Mixin apply for mod iris failed", "modConflict"),
        ] {
            assert_eq!(run(log).unwrap()["code"], code, "{log}");
        }
        assert!(run("[Render thread/INFO]: Stopping!").is_none());
    }
}
