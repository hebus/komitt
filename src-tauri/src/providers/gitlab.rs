use serde::Deserialize;

use std::collections::HashSet;

use super::common::{
    absolutize, clip_description, finalize_activity, get_json, normalize_hex, send_checked, strip_markdown,
    ActivityEvent, Label, PipelineStage, PrAction, PrDetail, PullRequest, Reviewer, ReviewerState,
    Viewer,
};

// ── GraphQL response shapes ─────────────────────────────────────────────────

#[derive(Deserialize)]
struct GqlResponse<T> {
    data: Option<T>,
    errors: Option<Vec<GqlError>>,
}

#[derive(Deserialize)]
struct GqlError {
    message: String,
}

#[derive(Deserialize)]
struct MrListData {
    project: Option<GqlProject>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlProject {
    merge_requests: Conn<GqlMr>,
}

#[derive(Deserialize)]
struct Conn<T> {
    nodes: Vec<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlUser {
    username: String,
    avatar_url: Option<String>,
    /// Only present on `reviewers` nodes, never on `author` / `approvedBy`.
    merge_request_interaction: Option<GqlInteraction>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlInteraction {
    review_state: Option<String>,
}

#[derive(Deserialize)]
struct GqlLabel {
    title: String,
    color: String,
}

// Every connection below is Option: GitLab returns null instead of an empty
// connection when the token lacks permission on that sub-resource, and a
// missing Option would drop the whole repository.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlMr {
    iid: String,
    title: String,
    web_url: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    draft: bool,
    created_at: String,
    updated_at: String,
    source_branch: String,
    target_branch: String,
    #[serde(default)]
    approved: bool,
    /// Computed asynchronously by GitLab: CHECKING / UNCHECKED right after a push.
    detailed_merge_status: Option<String>,
    /// Preferred over `detailedMergeStatus == CONFLICT`: that status exposes a
    /// single blocker, so another one (e.g. a failing pipeline) can mask a conflict.
    #[serde(default)]
    conflicts: bool,
    head_pipeline: Option<GqlPipeline>,
    author: Option<GqlUser>,
    labels: Option<Conn<GqlLabel>>,
    approved_by: Option<Conn<GqlUser>>,
    reviewers: Option<Conn<GqlUser>>,
}

#[derive(Deserialize)]
struct GqlPipeline {
    status: Option<String>,
}

#[derive(Deserialize)]
struct MrStateData {
    project: Option<GqlProjectMr>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlProjectMr {
    merge_request: Option<GqlMrState>,
}

#[derive(Deserialize)]
struct GqlMrState {
    state: String,
}

// ── GraphQL queries ─────────────────────────────────────────────────────────

// `state: opened` is lowercase and `sort: UPDATED_DESC` is uppercase — that
// asymmetry is the actual GitLab schema. Every nested connection is bounded so
// the query stays well under the complexity ceiling (250 when authenticated).
const MR_QUERY: &str = r#"
query GetOpenMRs($fullPath: ID!, $first: Int!) {
  project(fullPath: $fullPath) {
    mergeRequests(state: opened, sort: UPDATED_DESC, first: $first) {
      nodes {
        iid
        title
        webUrl
        description
        draft
        createdAt
        updatedAt
        sourceBranch
        targetBranch
        approved
        detailedMergeStatus
        conflicts
        headPipeline { status }
        author { username avatarUrl }
        labels(first: 10) { nodes { title color } }
        approvedBy(first: 20) { nodes { username avatarUrl } }
        reviewers(first: 20) {
          nodes {
            username
            avatarUrl
            mergeRequestInteraction { reviewState }
          }
        }
      }
    }
  }
}
"#;

const MR_STATE_QUERY: &str = r#"
query MrState($fullPath: ID!, $iid: String!) {
  project(fullPath: $fullPath) {
    mergeRequest(iid: $iid) { state }
  }
}
"#;

// ── Public API ──────────────────────────────────────────────────────────────

/// `owner` carries the full namespace path (e.g. "sinequa/rnd"), so the
/// project full path is simply "{owner}/{repo}".
pub async fn fetch_prs(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
) -> Result<Vec<PullRequest>, String> {
    let body = serde_json::json!({
        "query": MR_QUERY,
        "variables": { "fullPath": format!("{}/{}", owner, repo), "first": 50 },
    });

    let data: MrListData = post_graphql(client, base_url, token, &body).await?;

    let project = data
        .project
        .ok_or_else(|| format!("Project '{}/{}' not found or not accessible", owner, repo))?;

    Ok(project
        .merge_requests
        .nodes
        .into_iter()
        .filter_map(|mr| map_mr(base_url, mr))
        .collect())
}

pub async fn check_merged(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> Result<bool, String> {
    let body = serde_json::json!({
        "query": MR_STATE_QUERY,
        "variables": {
            "fullPath": format!("{}/{}", owner, repo),
            "iid": number.to_string(),
        },
    });

    let data: MrStateData = post_graphql(client, base_url, token, &body).await?;

    Ok(data
        .project
        .and_then(|p| p.merge_request)
        .map(|mr| mr.state == "merged")
        .unwrap_or(false))
}

async fn post_graphql<T: serde::de::DeserializeOwned>(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    body: &serde_json::Value,
) -> Result<T, String> {
    let response = client
        .post(format!("{}/api/graphql", base_url))
        .header("Authorization", format!("Bearer {}", token))
        .header("Content-Type", "application/json")
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }

    let gql: GqlResponse<T> = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    if let Some(errors) = gql.errors {
        if !errors.is_empty() {
            return Err(errors
                .iter()
                .map(|e| e.message.clone())
                .collect::<Vec<_>>()
                .join(", "));
        }
    }

    gql.data.ok_or_else(|| "Empty GraphQL response".to_string())
}

// ── Mapping ─────────────────────────────────────────────────────────────────

fn user_nodes(conn: &Option<Conn<GqlUser>>) -> &[GqlUser] {
    conn.as_ref().map(|c| c.nodes.as_slice()).unwrap_or(&[])
}

/// `MERGEABLE` is the only status meaning "nothing blocks the merge". The
/// statuses below are transient (GitLab is still computing), so they map to
/// unknown rather than to "blocked". Everything else (CONFLICT, CI_MUST_PASS,
/// NOT_APPROVED, DRAFT_STATUS, DISCUSSIONS_NOT_RESOLVED…) is a real blocker.
fn mergeable_from_status(status: Option<&str>) -> Option<bool> {
    match status? {
        "MERGEABLE" => Some(true),
        "CHECKING" | "UNCHECKED" | "PREPARING" => None,
        _ => Some(false),
    }
}

/// Pipeline status (GraphQL `SUCCESS`, REST `success`) → "passed" | "failed" |
/// "running" | "none". Canceled / skipped / manual / missing carry no signal.
fn pipeline_from_status(status: Option<&str>) -> &'static str {
    match status.map(str::to_ascii_uppercase).as_deref() {
        Some("SUCCESS") | Some("SUCCESS_WITH_WARNINGS") => "passed",
        Some("FAILED") => "failed",
        Some("RUNNING") | Some("PENDING") | Some("CREATED") | Some("PREPARING")
        | Some("WAITING_FOR_RESOURCE") | Some("SCHEDULED") => "running",
        _ => "none",
    }
}

fn map_mr(base_url: &str, mr: GqlMr) -> Option<PullRequest> {
    // `iid` is a String in the GitLab schema. Drop the MR rather than coercing
    // to 0: the frontend keys its new/merged diff map by `number`.
    let number: u64 = mr.iid.parse().ok()?;
    let pipeline = pipeline_from_status(mr.head_pipeline.as_ref().and_then(|p| p.status.as_deref()));

    let to_reviewer = |u: &GqlUser| Reviewer {
        login: u.username.clone(),
        avatar_url: absolutize(base_url, u.avatar_url.as_deref()),
    };
    let changes_requested = user_nodes(&mr.reviewers).iter().any(|r| {
        r.merge_request_interaction
            .as_ref()
            .and_then(|i| i.review_state.as_deref())
            == Some("REQUESTED_CHANGES")
    });

    // `approved` means "all *required* approvals are in". A 1-of-2 MR stays
    // REVIEW_REQUIRED while still exposing its approvers, which is what drives
    // the partially-approved card background — same semantics as GitHub.
    let review_decision = Some(
        if changes_requested {
            "CHANGES_REQUESTED"
        } else if mr.approved {
            "APPROVED"
        } else {
            "REVIEW_REQUIRED"
        }
        .to_string(),
    );

    Some(PullRequest {
        number,
        title: mr.title,
        url: mr.web_url,
        is_draft: mr.draft,
        created_at: mr.created_at,
        updated_at: mr.updated_at,
        head_ref_name: mr.source_branch,
        base_ref_name: mr.target_branch,
        review_decision,
        mergeable: mergeable_from_status(mr.detailed_merge_status.as_deref()),
        has_conflicts: mr.conflicts || mr.detailed_merge_status.as_deref() == Some("CONFLICT"),
        // Only a hard FAILED counts: SUCCESS_WITH_WARNINGS (allowed failures),
        // RUNNING, PENDING, CANCELED… are not "the pipeline broke".
        pipeline_failed: pipeline == "failed",
        pipeline: pipeline.to_string(),
        author: mr
            .author
            .as_ref()
            .map(to_reviewer)
            .unwrap_or_else(|| Reviewer {
                login: "ghost".to_string(),
                avatar_url: String::new(),
            }),
        labels: mr
            .labels
            .map(|c| {
                c.nodes
                    .into_iter()
                    .map(|l| Label {
                        name: l.title,
                        color: normalize_hex(&l.color),
                    })
                    .collect()
            })
            .unwrap_or_default(),
        requested_reviewers: user_nodes(&mr.reviewers).iter().map(to_reviewer).collect(),
        approvers: user_nodes(&mr.approved_by).iter().map(to_reviewer).collect(),
        description: clip_description(mr.description),
    })
}

// ── Detail view + actions (REST v4) ─────────────────────────────────────────

/// Percent-encodes everything but unreserved characters, so "sinequa/rnd/app"
/// becomes "sinequa%2Frnd%2Fapp", the form `/projects/:id` expects.
fn encode_project_path(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for b in path.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn project_url(base_url: &str, owner: &str, repo: &str) -> String {
    format!(
        "{}/api/v4/projects/{}",
        base_url,
        encode_project_path(&format!("{}/{}", owner, repo))
    )
}

fn api_req(
    client: &reqwest::Client,
    method: reqwest::Method,
    url: &str,
    token: &str,
) -> reqwest::RequestBuilder {
    client
        .request(method, url)
        .header("Authorization", format!("Bearer {}", token))
}

#[derive(Deserialize)]
struct RestUser {
    username: String,
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct RestMr {
    title: String,
    description: Option<String>,
    created_at: String,
    author: Option<RestUser>,
    #[serde(default)]
    reviewers: Vec<RestUser>,
}

#[derive(Deserialize)]
struct RestPipeline {
    id: u64,
    status: String,
    created_at: Option<String>,
    updated_at: Option<String>,
}

#[derive(Deserialize)]
struct RestJob {
    id: u64,
    name: String,
    status: String,
    duration: Option<f64>,
}

#[derive(Deserialize, Default)]
struct RestApprovals {
    #[serde(default)]
    approved_by: Vec<RestApprover>,
}

#[derive(Deserialize)]
struct RestApprover {
    user: RestUser,
}

#[derive(Deserialize)]
struct RestNote {
    body: String,
    #[serde(default)]
    system: bool,
    author: Option<RestUser>,
    created_at: String,
}

#[derive(Deserialize)]
struct RestViewer {
    username: String,
    name: Option<String>,
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct ReviewersData {
    project: Option<ReviewersProject>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewersProject {
    merge_request: Option<ReviewersMr>,
}

#[derive(Deserialize)]
struct ReviewersMr {
    reviewers: Option<Conn<GqlUser>>,
}

// REST does not expose "requested changes"; the GraphQL review state does.
const MR_REVIEW_STATES_QUERY: &str = r#"
query MrReviewStates($fullPath: ID!, $iid: String!) {
  project(fullPath: $fullPath) {
    mergeRequest(iid: $iid) {
      reviewers(first: 20) { nodes { username mergeRequestInteraction { reviewState } } }
    }
  }
}
"#;

fn map_job_status(status: &str) -> &'static str {
    match status {
        "success" => "passed",
        "failed" => "failed",
        "running" => "running",
        "created" | "pending" | "preparing" | "waiting_for_resource" | "scheduled" => "queued",
        // canceled / skipped / manual and anything new
        _ => "skipped",
    }
}

fn map_job(job: &RestJob) -> PipelineStage {
    PipelineStage {
        name: job.name.clone(),
        status: map_job_status(&job.status).to_string(),
        duration_secs: job.duration.filter(|d| *d >= 0.0).map(|d| d.round() as u64),
        job_id: Some(job.id),
    }
}

/// Reviewers in the order GitLab lists them, then approvers who were never
/// asked to review. Approved wins over requested; "changes requested" (from
/// the GraphQL review state) wins over both.
fn merge_reviewers(
    reviewers: &[Reviewer],
    approvers: &[Reviewer],
    changes_requested: &HashSet<String>,
) -> Vec<ReviewerState> {
    let state_of = |login: &str| {
        if changes_requested.contains(login) {
            "changes_requested"
        } else if approvers.iter().any(|a| a.login == login) {
            "approved"
        } else {
            "requested"
        }
    };
    let mut out: Vec<ReviewerState> = reviewers
        .iter()
        .map(|r| ReviewerState {
            login: r.login.clone(),
            avatar_url: r.avatar_url.clone(),
            state: state_of(&r.login).to_string(),
        })
        .collect();
    for a in approvers {
        if !reviewers.iter().any(|r| r.login == a.login) {
            out.push(ReviewerState {
                login: a.login.clone(),
                avatar_url: a.avatar_url.clone(),
                state: state_of(&a.login).to_string(),
            });
        }
    }
    out
}

fn build_activity(
    opener: Option<&str>,
    created_at: &str,
    notes: &[RestNote],
    pipeline: Option<&RestPipeline>,
) -> Vec<ActivityEvent> {
    let mut events = vec![ActivityEvent {
        text: format!("{} opened this merge request", opener.unwrap_or("ghost")),
        time: created_at.to_string(),
    }];
    for n in notes {
        let who = n.author.as_ref().map_or("ghost", |a| a.username.as_str());
        let text = if n.system {
            let what = strip_markdown(&n.body);
            if what.is_empty() {
                continue;
            }
            format!("{} {}", who, what)
        } else {
            format!("{} commented", who)
        };
        events.push(ActivityEvent { text, time: n.created_at.clone() });
    }
    if let Some(p) = pipeline {
        let label = match pipeline_from_status(Some(&p.status)) {
            "passed" => Some("passed"),
            "failed" => Some("failed"),
            "running" => Some("running"),
            _ => None,
        };
        if let (Some(label), Some(time)) = (label, p.updated_at.as_ref().or(p.created_at.as_ref())) {
            events.push(ActivityEvent {
                text: format!("Pipeline {}", label),
                time: time.clone(),
            });
        }
    }
    finalize_activity(events)
}

/// Newest pipeline of the MR and its jobs (oldest job first).
async fn fetch_pipeline(
    client: &reqwest::Client,
    token: &str,
    mr_url: &str,
    project: &str,
) -> Result<(Option<RestPipeline>, Vec<RestJob>), String> {
    let pipelines: Vec<RestPipeline> = get_json(api_req(
        client,
        reqwest::Method::GET,
        &format!("{mr_url}/pipelines"),
        token,
    ))
    .await?;
    let Some(latest) = pipelines.into_iter().next() else {
        return Ok((None, vec![]));
    };
    let mut jobs: Vec<RestJob> = get_json(api_req(
        client,
        reqwest::Method::GET,
        &format!("{project}/pipelines/{}/jobs?per_page=100", latest.id),
        token,
    ))
    .await
    .unwrap_or_default();
    jobs.reverse();
    Ok((Some(latest), jobs))
}

async fn fetch_changes_requested(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> HashSet<String> {
    let body = serde_json::json!({
        "query": MR_REVIEW_STATES_QUERY,
        "variables": { "fullPath": format!("{}/{}", owner, repo), "iid": number.to_string() },
    });
    let data: Result<ReviewersData, String> = post_graphql(client, base_url, token, &body).await;
    data.ok()
        .and_then(|d| d.project)
        .and_then(|p| p.merge_request)
        .and_then(|m| m.reviewers)
        .map(|c| {
            c.nodes
                .into_iter()
                .filter(|u| {
                    u.merge_request_interaction
                        .as_ref()
                        .and_then(|i| i.review_state.as_deref())
                        == Some("REQUESTED_CHANGES")
                })
                .map(|u| u.username)
                .collect()
        })
        .unwrap_or_default()
}

/// The MR itself is required; pipeline, approvals, notes and review states are
/// best effort so a missing permission on one of them does not blank the view.
pub async fn fetch_detail(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> Result<PrDetail, String> {
    let project = project_url(base_url, owner, repo);
    let mr_url = format!("{project}/merge_requests/{number}");
    let get = |url: String| api_req(client, reqwest::Method::GET, &url, token);

    let mr: RestMr = get_json(get(mr_url.clone())).await?;

    let (pipeline, approvals, notes, changes) = tokio::join!(
        fetch_pipeline(client, token, &mr_url, &project),
        get_json::<RestApprovals>(get(format!("{mr_url}/approvals"))),
        get_json::<Vec<RestNote>>(get(format!(
            "{mr_url}/notes?order_by=created_at&sort=desc&per_page=30"
        ))),
        fetch_changes_requested(client, base_url, token, owner, repo, number),
    );
    let (pipeline, jobs) = pipeline.unwrap_or_default();
    let approvals = approvals.unwrap_or_default();
    let notes = notes.unwrap_or_default();

    let to_reviewer = |u: &RestUser| Reviewer {
        login: u.username.clone(),
        avatar_url: absolutize(base_url, u.avatar_url.as_deref()),
    };
    let reviewers: Vec<Reviewer> = mr.reviewers.iter().map(to_reviewer).collect();
    let approvers: Vec<Reviewer> = approvals.approved_by.iter().map(|a| to_reviewer(&a.user)).collect();

    Ok(PrDetail {
        description: mr.description.clone().unwrap_or_default(),
        pipeline_stages: jobs.iter().map(map_job).collect(),
        reviewers: merge_reviewers(&reviewers, &approvers, &changes),
        activity: build_activity(
            mr.author.as_ref().map(|a| a.username.as_str()),
            &mr.created_at,
            &notes,
            pipeline.as_ref(),
        ),
    })
}

pub async fn fetch_viewer(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
) -> Result<Viewer, String> {
    let v: RestViewer = get_json(api_req(
        client,
        reqwest::Method::GET,
        &format!("{}/api/v4/user", base_url),
        token,
    ))
    .await?;
    Ok(Viewer::new(v.username, v.name, absolutize(base_url, v.avatar_url.as_deref())))
}

/// Strips a leading Draft:/[Draft]/(Draft)/WIP:/[WIP] marker, `None` if the
/// title has none.
fn strip_draft_prefix(title: &str) -> Option<String> {
    let trimmed = title.trim_start();
    ["draft:", "[draft]", "(draft)", "wip:", "[wip]"]
        .iter()
        .find(|p| {
            trimmed
                .get(..p.len())
                .is_some_and(|head| head.eq_ignore_ascii_case(p))
        })
        .map(|p| trimmed[p.len()..].trim_start().to_string())
}

/// Replays one job of the pipeline (GitLab creates a new job; later stages follow it).
pub async fn retry_job(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    job_id: u64,
) -> Result<(), String> {
    let url = format!("{}/jobs/{job_id}/retry", project_url(base_url, owner, repo));
    send_checked(api_req(client, reqwest::Method::POST, &url, token).json(&serde_json::json!({})))
        .await
        .map(|_| ())
}

pub async fn run_action(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
    action: PrAction,
) -> Result<(), String> {
    use reqwest::Method;
    let project = project_url(base_url, owner, repo);
    let mr_url = format!("{project}/merge_requests/{number}");
    let empty = serde_json::json!({});

    match action {
        PrAction::Approve => {
            send_checked(api_req(client, Method::POST, &format!("{mr_url}/approve"), token).json(&empty))
                .await?;
        }
        PrAction::Merge => {
            send_checked(api_req(client, Method::PUT, &format!("{mr_url}/merge"), token).json(&empty))
                .await?;
        }
        PrAction::Rebase => {
            send_checked(api_req(client, Method::PUT, &format!("{mr_url}/rebase"), token).json(&empty))
                .await?;
        }
        PrAction::RetryPipeline => {
            let pipelines: Vec<RestPipeline> =
                get_json(api_req(client, Method::GET, &format!("{mr_url}/pipelines"), token)).await?;
            let latest = pipelines
                .first()
                .ok_or_else(|| "No pipeline found for this merge request".to_string())?;
            send_checked(api_req(
                client,
                Method::POST,
                &format!("{project}/pipelines/{}/retry", latest.id),
                token,
            ))
            .await?;
        }
        PrAction::MarkReady => {
            let first = send_checked(
                api_req(client, Method::PUT, &mr_url, token).json(&serde_json::json!({ "draft": false })),
            )
            .await;
            if let Err(first_err) = first {
                // Older instances ignore or reject `draft`: drop the title marker instead.
                let mr: RestMr = get_json(api_req(client, Method::GET, &mr_url, token))
                    .await
                    .map_err(|_| first_err.clone())?;
                let Some(title) = strip_draft_prefix(&mr.title) else {
                    return Err(first_err);
                };
                send_checked(
                    api_req(client, Method::PUT, &mr_url, token)
                        .json(&serde_json::json!({ "title": title })),
                )
                .await?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const BASE: &str = "https://gitlab.chapsvision.in";

    fn mr_from(json: serde_json::Value) -> Option<PullRequest> {
        map_mr(BASE, serde_json::from_value::<GqlMr>(json).expect("fixture must parse"))
    }

    fn fixture() -> serde_json::Value {
        serde_json::json!({
            "iid": "412",
            "title": "Fix login redirect",
            "webUrl": "https://gitlab.chapsvision.in/sinequa/rnd/app/-/merge_requests/412",
            "draft": false,
            "createdAt": "2026-08-01T09:12:33Z",
            "updatedAt": "2026-08-05T14:02:10Z",
            "sourceBranch": "fix/login-redirect",
            "targetBranch": "main",
            "approved": false,
            "author": { "username": "otome", "avatarUrl": "/uploads/-/system/user/avatar/42/a.png" },
            "labels": { "nodes": [{ "title": "bug", "color": "#d9534f" }] },
            "approvedBy": { "nodes": [] },
            "reviewers": { "nodes": [] }
        })
    }

    #[test]
    fn maps_core_fields_and_parses_string_iid() {
        let pr = mr_from(fixture()).expect("should map");
        assert_eq!(pr.number, 412);
        assert_eq!(pr.head_ref_name, "fix/login-redirect");
        assert_eq!(pr.base_ref_name, "main");
        assert_eq!(pr.author.login, "otome");
        assert!(!pr.is_draft);
    }

    #[test]
    fn strips_hash_from_label_color() {
        let pr = mr_from(fixture()).expect("should map");
        assert_eq!(pr.labels[0].color, "d9534f");
        assert_eq!(pr.labels[0].name, "bug");
    }

    #[test]
    fn absolutizes_relative_avatar() {
        let pr = mr_from(fixture()).expect("should map");
        assert_eq!(
            pr.author.avatar_url,
            "https://gitlab.chapsvision.in/uploads/-/system/user/avatar/42/a.png"
        );
    }

    #[test]
    fn review_decision_pending_when_not_approved() {
        let pr = mr_from(fixture()).expect("should map");
        assert_eq!(pr.review_decision.as_deref(), Some("REVIEW_REQUIRED"));
    }

    #[test]
    fn review_decision_approved_when_all_required_approvals_in() {
        let mut json = fixture();
        json["approved"] = serde_json::json!(true);
        let pr = mr_from(json).expect("should map");
        assert_eq!(pr.review_decision.as_deref(), Some("APPROVED"));
    }

    #[test]
    fn review_decision_changes_requested_wins_over_approved() {
        let mut json = fixture();
        json["approved"] = serde_json::json!(true);
        json["reviewers"]["nodes"] = serde_json::json!([{
            "username": "reviewer1",
            "avatarUrl": null,
            "mergeRequestInteraction": { "reviewState": "REQUESTED_CHANGES" }
        }]);
        let pr = mr_from(json).expect("should map");
        assert_eq!(pr.review_decision.as_deref(), Some("CHANGES_REQUESTED"));
        assert_eq!(pr.requested_reviewers.len(), 1);
        assert_eq!(pr.requested_reviewers[0].avatar_url, "");
    }

    #[test]
    fn partial_approval_keeps_approvers_but_stays_pending() {
        let mut json = fixture();
        json["approvedBy"]["nodes"] = serde_json::json!([
            { "username": "alice", "avatarUrl": "https://cdn.example.com/a.png" }
        ]);
        let pr = mr_from(json).expect("should map");
        assert_eq!(pr.review_decision.as_deref(), Some("REVIEW_REQUIRED"));
        assert_eq!(pr.approvers.len(), 1);
        assert_eq!(pr.approvers[0].avatar_url, "https://cdn.example.com/a.png");
    }

    #[test]
    fn survives_null_connections_and_missing_author() {
        let mut json = fixture();
        json["author"] = serde_json::Value::Null;
        json["labels"] = serde_json::Value::Null;
        json["approvedBy"] = serde_json::Value::Null;
        json["reviewers"] = serde_json::Value::Null;
        let pr = mr_from(json).expect("should still map");
        assert_eq!(pr.author.login, "ghost");
        assert!(pr.labels.is_empty());
        assert!(pr.approvers.is_empty());
        assert!(pr.requested_reviewers.is_empty());
    }

    #[test]
    fn mergeable_only_when_status_is_mergeable() {
        let mut json = fixture();
        json["detailedMergeStatus"] = serde_json::json!("MERGEABLE");
        assert_eq!(mr_from(json).unwrap().mergeable, Some(true));
    }

    #[test]
    fn blockers_are_not_mergeable() {
        for status in ["CONFLICT", "CI_MUST_PASS", "NOT_APPROVED", "DRAFT_STATUS", "NEED_REBASE"] {
            let mut json = fixture();
            json["detailedMergeStatus"] = serde_json::json!(status);
            assert_eq!(mr_from(json).unwrap().mergeable, Some(false), "{status}");
        }
    }

    #[test]
    fn conflicts_flag_is_reported_even_when_another_blocker_is_shown() {
        let mut json = fixture();
        json["detailedMergeStatus"] = serde_json::json!("CI_MUST_PASS");
        json["conflicts"] = serde_json::json!(true);
        assert!(mr_from(json).unwrap().has_conflicts);
    }

    #[test]
    fn conflict_status_alone_also_counts() {
        let mut json = fixture();
        json["detailedMergeStatus"] = serde_json::json!("CONFLICT");
        assert!(mr_from(json).unwrap().has_conflicts);
    }

    #[test]
    fn no_conflicts_by_default() {
        assert!(!mr_from(fixture()).unwrap().has_conflicts);
    }

    #[test]
    fn transient_or_missing_status_is_unknown() {
        for status in ["CHECKING", "UNCHECKED", "PREPARING"] {
            let mut json = fixture();
            json["detailedMergeStatus"] = serde_json::json!(status);
            assert_eq!(mr_from(json).unwrap().mergeable, None, "{status}");
        }
        // Field absent from the fixture → unknown, not blocked.
        assert_eq!(mr_from(fixture()).unwrap().mergeable, None);
    }

    #[test]
    fn pipeline_failed_only_on_failed_status() {
        for (status, expected) in [
            ("FAILED", true),
            ("SUCCESS", false),
            ("SUCCESS_WITH_WARNINGS", false),
            ("RUNNING", false),
            ("PENDING", false),
            ("CANCELED", false),
        ] {
            let mut json = fixture();
            json["headPipeline"] = serde_json::json!({ "status": status });
            assert_eq!(mr_from(json).unwrap().pipeline_failed, expected, "{status}");
        }
    }

    #[test]
    fn no_pipeline_is_not_a_failure() {
        assert!(!mr_from(fixture()).unwrap().pipeline_failed);
        let mut json = fixture();
        json["headPipeline"] = serde_json::Value::Null;
        assert!(!mr_from(json).unwrap().pipeline_failed);
    }

    #[test]
    fn pipeline_state_mapping() {
        for (status, expected) in [
            ("SUCCESS", "passed"),
            ("SUCCESS_WITH_WARNINGS", "passed"),
            ("success", "passed"),
            ("FAILED", "failed"),
            ("failed", "failed"),
            ("RUNNING", "running"),
            ("PENDING", "running"),
            ("CREATED", "running"),
            ("PREPARING", "running"),
            ("waiting_for_resource", "running"),
            ("SCHEDULED", "running"),
            ("CANCELED", "none"),
            ("SKIPPED", "none"),
            ("MANUAL", "none"),
        ] {
            assert_eq!(pipeline_from_status(Some(status)), expected, "{status}");
            let mut json = fixture();
            json["headPipeline"] = serde_json::json!({ "status": status.to_ascii_uppercase() });
            let pr = mr_from(json).unwrap();
            assert_eq!(pr.pipeline, expected, "{status}");
            assert_eq!(pr.pipeline_failed, expected == "failed", "{status}");
        }
        assert_eq!(pipeline_from_status(None), "none");
        assert_eq!(mr_from(fixture()).unwrap().pipeline, "none");
    }

    #[test]
    fn job_status_and_duration_mapping() {
        for (status, expected) in [
            ("success", "passed"),
            ("failed", "failed"),
            ("running", "running"),
            ("created", "queued"),
            ("pending", "queued"),
            ("waiting_for_resource", "queued"),
            ("canceled", "skipped"),
            ("skipped", "skipped"),
            ("manual", "skipped"),
        ] {
            assert_eq!(map_job_status(status), expected, "{status}");
        }
        let job = |d: Option<f64>| map_job(&RestJob { id: 7, name: "build".into(), status: "success".into(), duration: d });
        assert_eq!(job(Some(41.6)).duration_secs, Some(42));
        assert_eq!(job(None).duration_secs, None);
        // Every GitLab job can be replayed on its own.
        assert_eq!(job(None).job_id, Some(7));
    }

    fn person(login: &str) -> Reviewer {
        Reviewer { login: login.into(), avatar_url: String::new() }
    }

    #[test]
    fn reviewers_merge_approvals_and_requested_changes() {
        let changes: HashSet<String> = ["theo".to_string()].into();
        let out = merge_reviewers(
            &[person("ada"), person("marc"), person("theo")],
            &[person("ada"), person("theo"), person("sana")],
            &changes,
        );
        let flat: Vec<_> = out.iter().map(|r| (r.login.as_str(), r.state.as_str())).collect();
        assert_eq!(
            flat,
            vec![
                ("ada", "approved"),
                ("marc", "requested"),
                ("theo", "changes_requested"),
                ("sana", "approved"),
            ]
        );
    }

    #[test]
    fn project_path_is_percent_encoded() {
        assert_eq!(encode_project_path("sinequa/rnd/my.app_x-1"), "sinequa%2Frnd%2Fmy.app_x-1");
        assert_eq!(
            project_url("https://gl.example.com", "sinequa/rnd", "app"),
            "https://gl.example.com/api/v4/projects/sinequa%2Frnd%2Fapp"
        );
    }

    #[test]
    fn draft_prefix_stripping() {
        assert_eq!(strip_draft_prefix("Draft: fix it").as_deref(), Some("fix it"));
        assert_eq!(strip_draft_prefix("[Draft] fix it").as_deref(), Some("fix it"));
        assert_eq!(strip_draft_prefix("(draft)fix it").as_deref(), Some("fix it"));
        assert_eq!(strip_draft_prefix("WIP: fix it").as_deref(), Some("fix it"));
        assert_eq!(strip_draft_prefix("[wip]   fix it").as_deref(), Some("fix it"));
        assert_eq!(strip_draft_prefix("fix: drafting"), None);
        assert_eq!(strip_draft_prefix("é"), None);
    }

    #[test]
    fn activity_cleans_system_notes_and_adds_pipeline() {
        let note = |system: bool, body: &str, who: &str, at: &str| RestNote {
            body: body.into(),
            system,
            author: Some(RestUser { username: who.into(), avatar_url: None }),
            created_at: at.into(),
        };
        let notes = vec![
            note(true, "changed target branch from `main` to `develop`", "ada", "2026-01-02T10:00:00Z"),
            note(false, "looks good to me", "marc", "2026-01-03T10:00:00Z"),
            note(true, "", "bot", "2026-01-03T11:00:00Z"),
        ];
        let pipeline = RestPipeline {
            id: 1,
            status: "failed".into(),
            created_at: Some("2026-01-01T10:00:00Z".into()),
            updated_at: Some("2026-01-02T12:00:00Z".into()),
        };
        let out = build_activity(Some("ada"), "2026-01-01T09:00:00Z", &notes, Some(&pipeline));
        let texts: Vec<_> = out.iter().map(|e| e.text.as_str()).collect();
        assert_eq!(
            texts,
            vec![
                "ada opened this merge request",
                "ada changed target branch from main to develop",
                "Pipeline failed",
                "marc commented",
            ]
        );
    }

    #[test]
    fn drops_merge_request_with_unparseable_iid() {
        let mut json = fixture();
        json["iid"] = serde_json::json!("not-a-number");
        assert!(mr_from(json).is_none());
    }
}
