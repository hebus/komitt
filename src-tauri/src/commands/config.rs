use serde::{Deserialize, Serialize};
use tauri::command;
use tauri_plugin_store::StoreExt;

use crate::providers::Provider;

fn default_github_url() -> String {
    "https://github.sinequa.com".to_string()
}

fn default_gitlab_url() -> String {
    "https://gitlab.chapsvision.in".to_string()
}

fn default_refresh_interval() -> u64 {
    60
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryConfig {
    pub id: String,
    /// GitHub: the owner. GitLab: the full namespace path, e.g. "sinequa/rnd".
    pub owner: String,
    pub name: String,
    pub label: Option<String>,
    #[serde(default)]
    pub provider: Provider,
    /// Dashboard column the repository sits in. Absent or unknown: the root (first) column.
    #[serde(default)]
    pub column_id: Option<String>,
}

/// A dashboard column (kanban style). The first one of `Config::columns` is the root column.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ColumnConfig {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
}

/// A sidebar highlight: PRs whose title matches `pattern` get `color` as their row background.
/// Rules are ordered, the first match wins. The front end owns their meaning (plain text or
/// regex, which colours are valid); the backend only keeps them.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Highlight {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub pattern: String,
    /// Where `pattern` is looked for: `"title"`, `"labels"` or `"both"`.
    #[serde(default = "default_target")]
    pub target: String,
    /// `false`: case-insensitive "contains". `true`: `pattern` is a regular expression.
    #[serde(default)]
    pub regex: bool,
    /// Any CSS colour, typically an rgba() with some transparency.
    #[serde(default)]
    pub color: String,
    /// How strong the colour shows, in percent of what it is as written: 100 leaves it alone,
    /// less fades it, more makes it brighter.
    #[serde(default = "default_intensity")]
    pub intensity: u32,
    /// Text colour of the row: `true` lets the app pick (theme text, or black / white when the
    /// theme text would not read on the highlighted background); `false` uses `text_tone`.
    #[serde(default = "default_text_auto")]
    pub text_auto: bool,
    /// Manual text colour as a grey level: 0 is black, 100 is white.
    #[serde(default = "default_text_tone")]
    pub text_tone: u32,
}

fn default_target() -> String {
    "title".to_string()
}

fn default_intensity() -> u32 {
    100
}

fn default_text_auto() -> bool {
    true
}

fn default_text_tone() -> u32 {
    100
}

impl Default for Highlight {
    fn default() -> Self {
        Highlight {
            id: String::new(),
            pattern: String::new(),
            target: default_target(),
            regex: false,
            color: String::new(),
            intensity: default_intensity(),
            text_auto: default_text_auto(),
            text_tone: default_text_tone(),
        }
    }
}

// Every field carries a `default` on purpose: `get_config` falls back to
// `Config::default()` when deserialization fails, so a single missing field
// would silently wipe the user's token and repositories. Keeping the struct
// additive makes future fields safe too. Never add `deny_unknown_fields`.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    #[serde(default)]
    pub github_token: String,
    #[serde(default = "default_github_url")]
    pub github_url: String,
    /// Token for github.com (fixed URL, no instance field).
    #[serde(default)]
    pub github_com_token: String,
    #[serde(default)]
    pub gitlab_token: String,
    #[serde(default = "default_gitlab_url")]
    pub gitlab_url: String,
    #[serde(default = "default_refresh_interval")]
    pub refresh_interval: u64,
    #[serde(default)]
    pub repositories: Vec<RepositoryConfig>,
    #[serde(default)]
    pub highlights: Vec<Highlight>,
    /// Dashboard columns, in display order. Empty: the front end creates the root column.
    #[serde(default)]
    pub columns: Vec<ColumnConfig>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            github_token: String::new(),
            github_url: default_github_url(),
            github_com_token: String::new(),
            gitlab_token: String::new(),
            gitlab_url: default_gitlab_url(),
            refresh_interval: default_refresh_interval(),
            repositories: vec![],
            highlights: vec![],
            columns: vec![],
        }
    }
}

/// Bundle identifier of the app before it was renamed to Komitt. Its data folder
/// sits next to ours, and holds the tokens and repositories to carry over.
const LEGACY_IDENTIFIER: &str = "com.sinequa.prdashboard";

/// Reads a `config.json` written by `tauri-plugin-store` (`{ "config": { … } }`).
/// `None` when the file is not a store, has no `config`, or the value is not a usable Config.
fn parse_legacy_store(contents: &str) -> Option<Config> {
    let root: serde_json::Value = serde_json::from_str(contents).ok()?;
    let raw = root.get("config")?.clone();
    serde_json::from_value::<Config>(raw).ok()
}

/// The config of the pre-Komitt app, if this machine has one.
fn read_legacy_config(app: &tauri::AppHandle) -> Option<Config> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().ok()?;
    let legacy = dir.parent()?.join(LEGACY_IDENTIFIER).join("config.json");
    let contents = std::fs::read_to_string(legacy).ok()?;
    parse_legacy_store(&contents)
}

/// The settings file, in the folder every build shares (installed app and `tauri dev`), see `shared`.
/// An absolute path: the store plugin only prefixes relative ones with the running app's own folder.
fn config_store(app: &tauri::AppHandle) -> Result<std::sync::Arc<tauri_plugin_store::Store<tauri::Wry>>, String> {
    let path = super::shared::shared_dir(app)?.join("config.json");
    app.store(path).map_err(|e| e.to_string())
}

#[command]
pub fn get_config(app: tauri::AppHandle) -> Result<Config, String> {
    let store = config_store(&app)?;

    let Some(raw) = store.get("config") else {
        // First launch of Komitt: take over the settings of the old "PR Dashboard"
        // install (read-only: its file is left untouched).
        if let Some(legacy) = read_legacy_config(&app) {
            store.set(
                "config",
                serde_json::to_value(&legacy).map_err(|e| e.to_string())?,
            );
            let _ = store.save();
            return Ok(legacy);
        }
        return Ok(Config::default());
    };

    match serde_json::from_value::<Config>(raw.clone()) {
        Ok(config) => Ok(config),
        Err(e) => {
            // Back the raw value up before the next save_config overwrites it,
            // so a config we failed to read is never lost for good.
            eprintln!("[config] deserialize failed: {e} — raw value kept as 'config.broken'");
            store.set("config.broken", raw);
            let _ = store.save();
            Ok(Config::default())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Exactly the shape stored by the GitHub-only versions of the app: no
    /// `provider` on repositories, no GitLab fields at all. It must keep
    /// deserializing, or `get_config` silently wipes the user's setup.
    #[test]
    fn reads_pre_gitlab_config_without_losing_anything() {
        let legacy = serde_json::json!({
            "githubToken": "ghp_secret",
            "githubUrl": "https://github.sinequa.com",
            "refreshInterval": 60,
            "repositories": [
                { "id": "sazqcuw", "owner": "Product", "name": "sba-atomic-js", "label": null }
            ]
        });

        let config: Config = serde_json::from_value(legacy).expect("legacy config must parse");

        assert_eq!(config.github_token, "ghp_secret");
        assert_eq!(config.repositories.len(), 1);
        assert_eq!(config.repositories[0].name, "sba-atomic-js");
        assert_eq!(config.repositories[0].provider, Provider::Github);
        assert_eq!(config.gitlab_token, "");
        assert_eq!(config.gitlab_url, "https://gitlab.chapsvision.in");
        assert_eq!(config.github_com_token, "");
    }

    #[test]
    fn a_config_saved_before_highlights_has_none() {
        let config: Config = serde_json::from_value(serde_json::json!({ "githubToken": "ghp_x" }))
            .expect("config must parse");
        assert!(config.highlights.is_empty());
    }

    #[test]
    fn keeps_highlights_in_order() {
        let stored = serde_json::json!({
            "highlights": [
                { "id": "a", "pattern": "WIP", "regex": false, "color": "rgba(234, 179, 8, 0.16)" },
                { "id": "b", "pattern": "^fix(\\(.+\\))?:", "regex": true, "color": "rgba(34, 197, 94, 0.16)" },
                { "id": "c" }
            ]
        });

        let config: Config = serde_json::from_value(stored).expect("config must parse");

        assert_eq!(config.highlights.len(), 3);
        assert_eq!(config.highlights[0].pattern, "WIP");
        assert!(!config.highlights[0].regex);
        assert!(config.highlights[1].regex);
        // A rule missing its fields is kept as is, not dropped: the UI shows it as incomplete.
        assert_eq!(config.highlights[2], Highlight { id: "c".into(), ..Default::default() });
        // No intensity stored means "as written", not "invisible".
        assert_eq!(config.highlights[0].intensity, 100);
        // Text colour: automatic unless the user took over.
        assert!(config.highlights[0].text_auto);
        assert_eq!(config.highlights[0].text_tone, 100);
        // Rules saved before labels could be matched keep matching the title.
        assert_eq!(config.highlights[0].target, "title");
    }

    #[test]
    fn keeps_the_highlight_target() {
        let stored = serde_json::json!({ "highlights": [{ "id": "a", "pattern": "bug", "target": "labels" }] });
        let config: Config = serde_json::from_value(stored).expect("config must parse");
        assert_eq!(config.highlights[0].target, "labels");
    }

    #[test]
    fn reads_github_com_repositories() {
        let stored = serde_json::json!({
            "githubComToken": "ghp_public",
            "repositories": [
                { "id": "a", "provider": "githubcom", "owner": "rust-lang", "name": "rust", "label": null }
            ]
        });

        let config: Config = serde_json::from_value(stored).expect("config must parse");

        assert_eq!(config.github_com_token, "ghp_public");
        assert_eq!(config.repositories[0].provider, Provider::GithubCom);
    }

    #[test]
    fn reads_config_with_gitlab_repositories() {
        let stored = serde_json::json!({
            "githubToken": "ghp_secret",
            "githubUrl": "https://github.sinequa.com",
            "gitlabToken": "glpat_secret",
            "gitlabUrl": "https://gitlab.chapsvision.in",
            "refreshInterval": 30,
            "repositories": [
                { "id": "a", "provider": "gitlab", "owner": "sinequa/rnd", "name": "app", "label": null }
            ]
        });

        let config: Config = serde_json::from_value(stored).expect("config must parse");

        assert_eq!(config.repositories[0].provider, Provider::Gitlab);
        assert_eq!(config.repositories[0].owner, "sinequa/rnd");
        assert_eq!(config.gitlab_token, "glpat_secret");
    }

    #[test]
    fn imports_the_config_of_the_old_app_from_its_store_file() {
        let store_file = r#"{ "config": {
            "githubToken": "ghp_secret",
            "refreshInterval": 45,
            "repositories": [ { "id": "a", "owner": "Product", "name": "app", "label": null } ]
        } }"#;
        let config = parse_legacy_store(store_file).expect("legacy store must import");
        assert_eq!(config.github_token, "ghp_secret");
        assert_eq!(config.refresh_interval, 45);
        assert_eq!(config.repositories.len(), 1);
    }

    #[test]
    fn legacy_import_ignores_files_that_are_not_a_config() {
        assert!(parse_legacy_store("{}").is_none());
        assert!(parse_legacy_store("not json").is_none());
        assert!(parse_legacy_store(r#"{ "config": 12 }"#).is_none());
    }

    #[test]
    fn unknown_fields_are_ignored_rather_than_fatal() {
        let from_a_newer_version = serde_json::json!({
            "githubToken": "ghp_secret",
            "repositories": [],
            "someFutureField": true
        });

        let config: Config = serde_json::from_value(from_a_newer_version).expect("must parse");
        assert_eq!(config.github_token, "ghp_secret");
        assert_eq!(config.refresh_interval, 60);
    }

    #[test]
    fn round_trips_through_json_in_camel_case() {
        let config = Config {
            gitlab_token: "glpat_secret".into(),
            repositories: vec![RepositoryConfig {
                id: "a".into(),
                owner: "sinequa/rnd".into(),
                name: "app".into(),
                label: None,
                provider: Provider::Gitlab,
                column_id: Some("c1".into()),
            }],
            columns: vec![ColumnConfig { id: "c1".into(), name: "Main".into() }],
            ..Config::default()
        };

        let json = serde_json::to_value(&config).expect("serializes");
        assert_eq!(json["gitlabToken"], "glpat_secret");
        assert_eq!(json["repositories"][0]["provider"], "gitlab");

        assert_eq!(json["repositories"][0]["columnId"], "c1");
        assert_eq!(json["columns"][0]["name"], "Main");

        let back: Config = serde_json::from_value(json).expect("deserializes");
        assert_eq!(back.repositories[0].provider, Provider::Gitlab);
        assert_eq!(back.repositories[0].column_id.as_deref(), Some("c1"));
        assert_eq!(back.columns.len(), 1);
    }

    #[test]
    fn a_config_saved_before_columns_has_none() {
        let config: Config = serde_json::from_value(serde_json::json!({
            "repositories": [{ "id": "a", "owner": "o", "name": "n" }]
        }))
        .expect("config must parse");
        assert!(config.columns.is_empty());
        assert_eq!(config.repositories[0].column_id, None);
    }
}

#[command]
pub fn save_config(app: tauri::AppHandle, config: Config) -> Result<(), String> {
    let store = config_store(&app)?;
    store.set(
        "config",
        serde_json::to_value(&config).map_err(|e| e.to_string())?,
    );
    store.save().map_err(|e| e.to_string())
}
