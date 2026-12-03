use serde::{Deserialize, Serialize};

// ── Provider ────────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Github,
    Gitlab,
    /// github.com itself (as opposed to a GitHub Enterprise Server instance).
    #[serde(rename = "githubcom")]
    GithubCom,
}

impl Provider {
    pub fn label(&self) -> &'static str {
        match self {
            Provider::Github => "GitHub",
            Provider::GithubCom => "GitHub.com",
            Provider::Gitlab => "GitLab",
        }
    }
}

// ── Public output types (shared by every provider) ──────────────────────────

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Reviewer {
    pub login: String,
    pub avatar_url: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Label {
    pub name: String,
    pub color: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PullRequest {
    pub number: u64,
    pub title: String,
    pub url: String,
    pub is_draft: bool,
    pub created_at: String,
    pub updated_at: String,
    pub head_ref_name: String,
    pub base_ref_name: String,
    pub review_decision: Option<String>,
    /// `Some(true)`: nothing blocks the merge. `Some(false)`: blocked (conflicts,
    /// failing pipeline, missing approvals, draft…). `None`: the host has not
    /// finished computing it yet, so the UI must not claim either way.
    pub mergeable: Option<bool>,
    /// The branch cannot be merged into its target as-is because of conflicts.
    /// Independent from `mergeable`: a conflicted PR is always `mergeable == false`,
    /// but GitLab reports only one blocker in `detailedMergeStatus`, so a failing
    /// pipeline can hide a conflict there.
    pub has_conflicts: bool,
    /// The latest CI pipeline / check suite on the head commit has failed.
    /// Running, pending or missing pipelines are `false`.
    pub pipeline_failed: bool,
    /// State of the latest pipeline / checks on the head commit:
    /// "passed" | "failed" | "running" | "none". `pipeline_failed` is always
    /// `pipeline == "failed"`.
    pub pipeline: String,
    pub author: Reviewer,
    pub labels: Vec<Label>,
    pub requested_reviewers: Vec<Reviewer>,
    pub approvers: Vec<Reviewer>,
    /// Start of the description, only there to be searched (ticket ids): the detail view fetches the
    /// whole thing. See `clip_description`.
    #[serde(default)]
    pub description: String,
}

/// How much of a description the list carries: enough to find a ticket id, without letting a huge
/// body (pasted logs, images as base64) bloat the payload of 50 PRs.
const DESCRIPTION_SEARCH_CHARS: usize = 4000;

pub fn clip_description(text: Option<String>) -> String {
    text.map(|t| t.chars().take(DESCRIPTION_SEARCH_CHARS).collect()).unwrap_or_default()
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepoPRs {
    pub repo: String,
    pub prs: Vec<PullRequest>,
    pub error: Option<String>,
    pub last_updated: Option<String>,
}

// ── Detail view types (fetched on demand for the selected PR/MR) ────────────

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PipelineStage {
    pub name: String,
    /// "passed" | "failed" | "running" | "queued" | "skipped"
    pub status: String,
    pub duration_secs: Option<u64>,
    /// Id of the job on the host when it can be replayed on its own (GitLab job, GitHub Actions
    /// job); `None` for what cannot (commit statuses, checks from other apps).
    pub job_id: Option<u64>,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReviewerState {
    pub login: String,
    pub avatar_url: String,
    /// "approved" | "requested" | "changes_requested"
    pub state: String,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEvent {
    pub text: String,
    /// ISO 8601
    pub time: String,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PrDetail {
    /// Raw markdown body, empty when the PR/MR has none.
    pub description: String,
    pub pipeline_stages: Vec<PipelineStage>,
    pub reviewers: Vec<ReviewerState>,
    /// Oldest first, capped to the most recent `ACTIVITY_LIMIT` events.
    pub activity: Vec<ActivityEvent>,
}

/// The account the token belongs to (shown in the sidebar footer).
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Viewer {
    pub login: String,
    /// Display name, `None` when the account has none.
    pub name: Option<String>,
    pub avatar_url: String,
}

impl Viewer {
    pub fn new(login: String, name: Option<String>, avatar_url: String) -> Self {
        Viewer {
            login,
            name: name.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()),
            avatar_url,
        }
    }
}

/// Actions the detail view can trigger on a PR/MR.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrAction {
    Approve,
    Merge,
    Rebase,
    RetryPipeline,
    MarkReady,
}

impl PrAction {
    pub fn parse(action: &str) -> Result<Self, String> {
        match action {
            "approve" => Ok(PrAction::Approve),
            "merge" => Ok(PrAction::Merge),
            "rebase" => Ok(PrAction::Rebase),
            "retry_pipeline" => Ok(PrAction::RetryPipeline),
            "mark_ready" => Ok(PrAction::MarkReady),
            other => Err(format!("Unknown action '{}'", other)),
        }
    }
}

pub const ACTIVITY_LIMIT: usize = 12;

// ── Helpers ─────────────────────────────────────────────────────────────────

pub fn make_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent(concat!("komitt/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())
}

pub fn repo_error(repo: String, msg: String) -> RepoPRs {
    RepoPRs {
        repo,
        prs: vec![],
        error: Some(msg),
        last_updated: None,
    }
}

/// The frontend renders label colors as `#${hex}` (PRCard.tsx), so the hex must
/// never carry its own '#'. GitHub returns "1d76db", GitLab returns "#1d76db"
/// and sometimes the 3-digit form "#fff".
pub fn normalize_hex(color: &str) -> String {
    let c = color.trim().trim_start_matches('#');
    let valid = |s: &str| s.chars().all(|ch| ch.is_ascii_hexdigit());
    match c.len() {
        3 if valid(c) => c.chars().flat_map(|ch| [ch, ch]).collect::<String>().to_ascii_lowercase(),
        6 if valid(c) => c.to_ascii_lowercase(),
        _ => "8a8a8a".to_string(),
    }
}

/// GitLab avatars can be relative ("/uploads/-/system/user/avatar/42/avatar.png")
/// or protocol-relative ("//www.gravatar.com/avatar/…").
pub fn absolutize(base: &str, url: Option<&str>) -> String {
    match url.map(str::trim).filter(|u| !u.is_empty()) {
        None => String::new(),
        Some(u) if u.starts_with("http://") || u.starts_with("https://") => u.to_string(),
        Some(u) if u.starts_with("//") => format!("https:{}", u),
        Some(u) => format!("{}/{}", base.trim_end_matches('/'), u.trim_start_matches('/')),
    }
}

fn parse_ts(time: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(time)
        .map(|d| d.timestamp())
        .unwrap_or(i64::MIN)
}

/// Sorts events oldest first and keeps only the `ACTIVITY_LIMIT` most recent.
pub fn finalize_activity(mut events: Vec<ActivityEvent>) -> Vec<ActivityEvent> {
    events.sort_by_key(|e| parse_ts(&e.time));
    if events.len() > ACTIVITY_LIMIT {
        let excess = events.len() - ACTIVITY_LIMIT;
        events.drain(..excess);
    }
    events
}

/// Whole seconds between two RFC 3339 timestamps; `None` if either is missing,
/// unparseable or the range is negative.
pub fn duration_between(start: Option<&str>, end: Option<&str>) -> Option<u64> {
    let start = chrono::DateTime::parse_from_rfc3339(start?).ok()?;
    let end = chrono::DateTime::parse_from_rfc3339(end?).ok()?;
    u64::try_from((end - start).num_seconds()).ok()
}

pub fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max.saturating_sub(1)).collect();
    format!("{}…", cut.trim_end())
}

/// Turns a markdown/HTML note into a short one-line plain sentence: keeps the
/// first non-empty line, unwraps `[text](url)`, drops emphasis/code marks and
/// HTML tags.
pub fn strip_markdown(input: &str) -> String {
    let first_line = input
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let chars: Vec<char> = first_line.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            // Image marker: the following `[alt](src)` is unwrapped below.
            '!' if chars.get(i + 1) == Some(&'[') => {}
            '[' => {
                let close = chars[i + 1..]
                    .iter()
                    .position(|&x| x == ']')
                    .map(|p| i + 1 + p);
                let link = close
                    .filter(|&cl| chars.get(cl + 1) == Some(&'('))
                    .and_then(|cl| {
                        chars[cl + 2..]
                            .iter()
                            .position(|&x| x == ')')
                            .map(|p| (cl, cl + 2 + p))
                    });
                if let Some((cl, end)) = link {
                    out.extend(&chars[i + 1..cl]);
                    i = end + 1;
                    continue;
                }
                out.push(c);
            }
            '<' if chars
                .get(i + 1)
                .is_some_and(|n| n.is_ascii_alphabetic() || *n == '/') =>
            {
                if let Some(p) = chars[i..].iter().position(|&x| x == '>') {
                    i += p + 1;
                    continue;
                }
                out.push(c);
            }
            '`' | '*' | '~' => {}
            _ => out.push(c),
        }
        i += 1;
    }
    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    truncate_chars(collapsed.trim_start_matches(['#', '>']).trim(), 120)
}

/// Pulls the API's own message out of an error body. Handles GitHub
/// (`message` + `errors[].message`) and GitLab (`message` / `error`, where
/// `message` can be a string, an array or an object).
fn extract_detail(body: &serde_json::Value) -> Option<String> {
    use serde_json::Value;
    let main = body.get("message").or_else(|| body.get("error"))?;
    let mut text = match main {
        Value::String(s) => s.clone(),
        Value::Array(a) => a
            .iter()
            .map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string()))
            .collect::<Vec<_>>()
            .join(", "),
        other => other.to_string(),
    };
    if let Some(errors) = body.get("errors").and_then(Value::as_array) {
        let extra: Vec<String> = errors
            .iter()
            .filter_map(|e| match e {
                Value::String(s) => Some(s.clone()),
                Value::Object(_) => e.get("message").and_then(Value::as_str).map(str::to_string),
                _ => None,
            })
            .collect();
        if !extra.is_empty() {
            text = format!("{} ({})", text, extra.join("; "));
        }
    }
    Some(text).filter(|t| !t.trim().is_empty())
}

/// `HTTP 405 Method Not Allowed: <api message>` — shown as-is in a UI toast.
pub fn error_message(status: reqwest::StatusCode, body: &str) -> String {
    match serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| extract_detail(&v))
    {
        Some(detail) => format!("HTTP {}: {}", status, detail),
        None => format!("HTTP {}", status),
    }
}

/// Sends the request and turns any non-2xx answer into a descriptive error.
pub async fn send_checked(req: reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
    let resp = req.send().await.map_err(|e| e.to_string())?;
    if resp.status().is_success() {
        return Ok(resp);
    }
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    Err(error_message(status, &body))
}

/// GET + JSON decode with the descriptive error handling of `send_checked`.
pub async fn get_json<T: serde::de::DeserializeOwned>(
    req: reqwest::RequestBuilder,
) -> Result<T, String> {
    send_checked(req)
        .await?
        .json::<T>()
        .await
        .map_err(|e| format!("Parse error: {}", e))
}

#[cfg(test)]
mod tests {
    #[test]
    fn description_is_clipped_for_the_list_and_may_be_absent() {
        assert_eq!(clip_description(None), "");
        assert_eq!(clip_description(Some("ES-1".into())), "ES-1");
        assert_eq!(clip_description(Some("é".repeat(5000))).chars().count(), 4000);
    }

    use super::*;

    fn ev(text: &str, time: &str) -> ActivityEvent {
        ActivityEvent { text: text.into(), time: time.into() }
    }

    #[test]
    fn activity_is_sorted_oldest_first_and_capped_to_most_recent() {
        let mut events: Vec<ActivityEvent> = (0..15)
            .map(|i| ev(&format!("e{i}"), &format!("2026-01-{:02}T10:00:00Z", i + 1)))
            .collect();
        events.reverse();
        let out = finalize_activity(events);
        assert_eq!(out.len(), ACTIVITY_LIMIT);
        assert_eq!(out.first().unwrap().text, "e3");
        assert_eq!(out.last().unwrap().text, "e14");
    }

    #[test]
    fn activity_sort_handles_mixed_offsets() {
        let out = finalize_activity(vec![
            ev("later", "2026-01-01T12:00:00Z"),
            ev("earlier", "2026-01-01T13:00:00+02:00"),
        ]);
        assert_eq!(out[0].text, "earlier");
    }

    #[test]
    fn duration_between_cases() {
        assert_eq!(
            duration_between(Some("2026-01-01T10:00:00Z"), Some("2026-01-01T10:01:12Z")),
            Some(72)
        );
        assert_eq!(duration_between(None, Some("2026-01-01T10:00:00Z")), None);
        assert_eq!(duration_between(Some("nope"), Some("2026-01-01T10:00:00Z")), None);
        assert_eq!(
            duration_between(Some("2026-01-01T10:00:10Z"), Some("2026-01-01T10:00:00Z")),
            None
        );
    }

    #[test]
    fn strip_markdown_flattens_notes() {
        assert_eq!(
            strip_markdown("changed target branch from `main` to **develop**"),
            "changed target branch from main to develop"
        );
        assert_eq!(
            strip_markdown("mentioned in [merge request !12](/a/b/-/merge_requests/12)"),
            "mentioned in merge request !12"
        );
        assert_eq!(strip_markdown("<p>hello <b>world</b></p>"), "hello world");
        assert_eq!(strip_markdown("a < b"), "a < b");
        assert_eq!(strip_markdown(""), "");
    }

    #[test]
    fn strip_markdown_keeps_first_line_only_and_truncates() {
        assert_eq!(
            strip_markdown("added 2 commits\n\n* abc - first\n* def - second"),
            "added 2 commits"
        );
        let long = "x".repeat(300);
        assert_eq!(strip_markdown(&long).chars().count(), 120);
    }

    #[test]
    fn error_message_extracts_api_detail() {
        use reqwest::StatusCode;
        assert_eq!(
            error_message(
                StatusCode::METHOD_NOT_ALLOWED,
                r#"{"message":"Pull Request is not mergeable"}"#
            ),
            "HTTP 405 Method Not Allowed: Pull Request is not mergeable"
        );
        assert_eq!(
            error_message(
                StatusCode::UNPROCESSABLE_ENTITY,
                r#"{"message":"Validation Failed","errors":[{"message":"nope"}]}"#
            ),
            "HTTP 422 Unprocessable Entity: Validation Failed (nope)"
        );
        assert_eq!(
            error_message(StatusCode::NOT_ACCEPTABLE, r#"{"message":["Branch cannot be merged"]}"#),
            "HTTP 406 Not Acceptable: Branch cannot be merged"
        );
        assert_eq!(
            error_message(StatusCode::UNAUTHORIZED, r#"{"error":"invalid_token"}"#),
            "HTTP 401 Unauthorized: invalid_token"
        );
        assert_eq!(error_message(StatusCode::BAD_GATEWAY, "<html>"), "HTTP 502 Bad Gateway");
    }

    #[test]
    fn viewer_name_is_none_when_blank() {
        assert_eq!(Viewer::new("ada".into(), Some("  ".into()), String::new()).name, None);
        assert_eq!(Viewer::new("ada".into(), None, String::new()).name, None);
        assert_eq!(
            Viewer::new("ada".into(), Some(" Ada Lin ".into()), String::new()).name,
            Some("Ada Lin".to_string())
        );
    }

    #[test]
    fn parses_known_actions_only() {
        assert_eq!(PrAction::parse("approve"), Ok(PrAction::Approve));
        assert_eq!(PrAction::parse("retry_pipeline"), Ok(PrAction::RetryPipeline));
        assert_eq!(PrAction::parse("mark_ready"), Ok(PrAction::MarkReady));
        assert!(PrAction::parse("explode").is_err());
    }

    #[test]
    fn normalize_hex_strips_leading_hash() {
        assert_eq!(normalize_hex("#1D76DB"), "1d76db");
        assert_eq!(normalize_hex("1d76db"), "1d76db");
    }

    #[test]
    fn normalize_hex_expands_short_form() {
        assert_eq!(normalize_hex("#fff"), "ffffff");
    }

    #[test]
    fn normalize_hex_falls_back_on_garbage() {
        assert_eq!(normalize_hex("rebeccapurple"), "8a8a8a");
        assert_eq!(normalize_hex(""), "8a8a8a");
    }

    #[test]
    fn absolutize_handles_every_shape() {
        let base = "https://gitlab.example.com";
        assert_eq!(absolutize(base, None), "");
        assert_eq!(absolutize(base, Some("")), "");
        assert_eq!(
            absolutize(base, Some("https://cdn.example.com/a.png")),
            "https://cdn.example.com/a.png"
        );
        assert_eq!(
            absolutize(base, Some("//gravatar.com/avatar/x")),
            "https://gravatar.com/avatar/x"
        );
        assert_eq!(
            absolutize(base, Some("/uploads/avatar.png")),
            "https://gitlab.example.com/uploads/avatar.png"
        );
    }
}
