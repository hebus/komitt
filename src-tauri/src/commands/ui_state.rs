//! The UI's remembered state (theme, folded repositories and branches) in one JSON file,
//! `ui-state.json` in the shared data folder (see `shared`).
//!
//! The webview's localStorage belongs to one origin, so the installed app and the dev build, which
//! have different identifiers, could never share it. The state lives here instead, is read by every
//! build, and is mirrored on the front end (`src/lib/uiState.ts`) so reads stay synchronous.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use super::shared::shared_dir;

const FILE: &str = "ui-state.json";

type Entries = BTreeMap<String, String>;

/// Serializes the read-modify-write cycles of this process. Two builds running at once each write a
/// whole file per change, which is fine for a handful of small values changed by hand.
static LOCK: Mutex<()> = Mutex::new(());

fn file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = shared_dir(app)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(FILE))
}

/// A missing file is an empty state. An unreadable one is set aside, never overwritten, so a bad
/// write can't silently destroy what was there.
fn read(path: &Path) -> Entries {
    let Ok(text) = fs::read_to_string(path) else {
        return Entries::new();
    };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(path, path.with_extension("json.bad"));
        Entries::new()
    })
}

fn write(path: &Path, entries: &Entries) -> Result<(), String> {
    let text = serde_json::to_string_pretty(entries).map_err(|e| e.to_string())?;
    // Written next to the target, then moved over it: a crash never leaves half a file.
    let temp = path.with_extension(format!("json.{}.tmp", std::process::id()));
    fs::write(&temp, text).map_err(|e| e.to_string())?;
    fs::rename(&temp, path).map_err(|e| e.to_string())
}

fn update(path: &Path, key: String, value: Option<String>) -> Result<(), String> {
    let mut entries = read(path);
    match value {
        Some(value) => entries.insert(key, value),
        None => entries.remove(&key),
    };
    write(path, &entries)
}

#[tauri::command]
pub fn ui_state_load(app: tauri::AppHandle) -> Result<Entries, String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(read(&file_path(&app)?))
}

/// Stores `value` under `key`, or forgets the key when `value` is `None`.
#[tauri::command]
pub fn ui_state_set(app: tauri::AppHandle, key: String, value: Option<String>) -> Result<(), String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    update(&file_path(&app)?, key, value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("komitt-ui-state-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.join(FILE)
    }

    #[test]
    fn a_missing_file_is_an_empty_state() {
        assert!(read(&temp_file("missing")).is_empty());
    }

    #[test]
    fn set_keeps_the_other_keys_and_remove_forgets() {
        let path = temp_file("set");
        update(&path, "a".into(), Some("1".into())).unwrap();
        update(&path, "b".into(), Some("2".into())).unwrap();
        update(&path, "a".into(), Some("3".into())).unwrap();
        let entries = read(&path);
        assert_eq!(entries.get("a").map(String::as_str), Some("3"));
        assert_eq!(entries.get("b").map(String::as_str), Some("2"));

        update(&path, "a".into(), None).unwrap();
        assert!(!read(&path).contains_key("a"));
        assert!(read(&path).contains_key("b"));
    }

    #[test]
    fn two_writers_do_not_lose_each_others_keys() {
        // The installed app and the dev build both do a read-modify-write on the same file.
        let path = temp_file("two");
        update(&path, "theme".into(), Some("light".into())).unwrap();
        update(&path, "folded".into(), Some("{}".into())).unwrap();
        let entries = read(&path);
        assert_eq!(entries.len(), 2);
    }

    #[test]
    fn an_unreadable_file_is_set_aside_not_overwritten() {
        let path = temp_file("bad");
        fs::write(&path, "{ not json").unwrap();
        assert!(read(&path).is_empty());
        assert!(!path.exists());
        assert!(path.with_extension("json.bad").exists());
    }
}
