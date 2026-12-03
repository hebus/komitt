//! Where the data shared by every build of the app lives.
//!
//! The dev build (`npm run tauri dev`, "Komitt Dev") has its own bundle identifier so it gets its own
//! webview profile and can run next to the installed app. Tauri derives the app's data folder from
//! that identifier, so left alone the dev build would start with empty settings. Everything that is
//! the user's settings is therefore kept in the folder of the *published* identifier, whichever
//! build is running.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

/// Identifier of the published app (`tauri.conf.json`). Its data folder is the shared one.
pub const PUBLISHED_IDENTIFIER: &str = "com.komitt.app";

/// The shared folder inside a platform's per-user data directory. For the published app this is
/// exactly the folder Tauri already uses for it, so existing installs keep their settings.
pub fn shared_dir_in(data_dir: &Path) -> PathBuf {
    data_dir.join(PUBLISHED_IDENTIFIER)
}

pub fn shared_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .data_dir()
        .map(|dir| shared_dir_in(&dir))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shared_folder_is_the_published_apps_data_folder() {
        let data = Path::new("data");
        assert_eq!(shared_dir_in(data), data.join("com.komitt.app"));
    }

    #[test]
    fn the_published_identifier_matches_the_tauri_config() {
        let conf = include_str!("../../tauri.conf.json");
        let json: serde_json::Value = serde_json::from_str(conf).expect("tauri.conf.json parses");
        assert_eq!(json["identifier"], PUBLISHED_IDENTIFIER);
    }
}
