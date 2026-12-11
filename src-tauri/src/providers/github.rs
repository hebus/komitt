use serde::Deserialize;

use super::common::{
    clip_description, duration_between, finalize_activity, get_json, normalize_hex, send_checked, ActivityEvent,
    Label, PipelineStage, PrAction, PrDetail, PullRequest, Reviewer, ReviewerState, Viewer,
};

// ── GraphQL response shapes ─────────────────────────────────────────────────

#[derive(Deserialize)]
struct GraphQLResponse {
    data: Option<GqlData>,
    errors: Option<Vec<GqlError>>,
}

#[derive(Deserialize)]
struct GqlError {
    message: String,
}

#[derive(Deserialize)]
struct GqlData {
    repository: Option<GqlRepository>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlRepository {
    pull_requests: PrConnection,
}

#[derive(Deserialize)]
struct PrConnection {
    nodes: Vec<GqlPR>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlUser {
    login: String,
    avatar_url: String,
}

#[derive(Deserialize)]
struct GqlLabel {
    name: String,
    color: String,
}

#[derive(Deserialize)]
struct GqlLabelConn {
    nodes: Vec<GqlLabel>,
}

#[derive(Deserialize)]
struct GqlReview {
    state: String,
    author: Option<GqlUser>,
}

#[derive(Deserialize)]
struct GqlReviewConn {
    nodes: Vec<GqlReview>,
}

#[derive(Deserialize)]
struct GqlCommitConn {
    nodes: Vec<GqlPrCommit>,
}

#[derive(Deserialize)]
struct GqlPrCommit {
    commit: GqlCommit,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlCommit {
    status_check_rollup: Option<GqlRollup>,
}

#[derive(Deserialize)]
struct GqlRollup {
    state: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlPR {
    number: u64,
    title: String,
    url: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    is_draft: bool,
    created_at: String,
    updated_at: String,
    head_ref_name: String,
    base_ref_name: String,
    review_decision: Option<String>,
    merge_state_status: Option<String>,
    commits: Option<GqlCommitConn>,
    author: Option<GqlUser>,
    labels: GqlLabelConn,
    reviews: GqlReviewConn,
    /// Absent when a (mocked or older) payload does not carry it.
    #[serde(default)]
    review_requests: Option<GqlReviewRequestConn>,
}

/// Pending review requests. A request is for a user or a team: only users carry a `login`, so
/// team requests deserialize to `None` and are skipped (we cannot tell if the viewer is in the team).
#[derive(Deserialize)]
struct GqlReviewRequestConn {
    nodes: Vec<GqlReviewRequest>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlReviewRequest {
    requested_reviewer: Option<GqlRequestedReviewer>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GqlRequestedReviewer {
    login: Option<String>,
    avatar_url: Option<String>,
}

// ── GraphQL query ───────────────────────────────────────────────────────────

// `requestedReviewers` is not a field of the GraphQL `PullRequest` (only REST has it); the
// pending requests are `reviewRequests`, whose reviewer is a union of User / Team / Mannequin.
const PR_QUERY: &str = r#"
query GetOpenPRs($owner: String!, $repo: String!, $first: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequests(states: [OPEN], first: $first, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number
        title
        url
        body
        isDraft
        createdAt
        updatedAt
        headRefName
        baseRefName
        reviewDecision
        mergeStateStatus
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
        author { login avatarUrl }
        labels(first: 10) { nodes { name color } }
        reviews(last: 20) {
          nodes {
            state
            author { login avatarUrl }
          }
        }
        reviewRequests(first: 20) {
          nodes {
            requestedReviewer { ... on User { login avatarUrl } }
          }
        }
      }
    }
  }
}
"#;

// ── Endpoints ───────────────────────────────────────────────────────────────

/// `(graphql_url, rest_base)` for a web base URL. github.com serves its API
/// from `api.github.com`; GitHub Enterprise Server under `/api/graphql` and
/// `/api/v3` of the instance itself.
fn api_endpoints(base_url: &str) -> (String, String) {
    let base = base_url.trim_end_matches('/');
    if base.eq_ignore_ascii_case("https://github.com") {
        (
            "https://api.github.com/graphql".to_string(),
            "https://api.github.com".to_string(),
        )
    } else {
        (format!("{base}/api/graphql"), format!("{base}/api/v3"))
    }
}

// ── Public API ──────────────────────────────────────────────────────────────

pub async fn fetch_prs(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
) -> Result<Vec<PullRequest>, String> {
    let body = serde_json::json!({
        "query": PR_QUERY,
        "variables": { "owner": owner, "repo": repo, "first": 50 },
    });

    let response = client
        .post(api_endpoints(base_url).0)
        .header("Authorization", format!("Bearer {}", token))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }

    let gql: GraphQLResponse = response
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    if let Some(errors) = gql.errors {
        return Err(errors
            .iter()
            .map(|e| e.message.clone())
            .collect::<Vec<_>>()
            .join(", "));
    }

    Ok(gql
        .data
        .and_then(|d| d.repository)
        .map(|r| r.pull_requests.nodes.into_iter().map(map_pr).collect())
        .unwrap_or_default())
}

/// CLEAN and HAS_HOOKS can be merged right now. UNKNOWN means GitHub is still
/// computing; BEHIND, BLOCKED, DIRTY, DRAFT and UNSTABLE are all blockers
/// (UNSTABLE = failing, non-required checks: mergeable on paper, but not "green").
fn mergeable_from_state(state: Option<&str>) -> Option<bool> {
    match state? {
        "CLEAN" | "HAS_HOOKS" => Some(true),
        "UNKNOWN" => None,
        _ => Some(false),
    }
}

/// Rollup state of the head commit → "passed" | "failed" | "running" | "none".
fn pipeline_from_rollup(state: Option<&str>) -> &'static str {
    match state {
        Some("SUCCESS") => "passed",
        Some("FAILURE") | Some("ERROR") => "failed",
        Some("PENDING") | Some("EXPECTED") => "running",
        _ => "none",
    }
}

fn map_pr(pr: GqlPR) -> PullRequest {
    let pipeline = pipeline_from_rollup(
        pr.commits
            .as_ref()
            .and_then(|c| c.nodes.last())
            .and_then(|n| n.commit.status_check_rollup.as_ref())
            .and_then(|r| r.state.as_deref()),
    );
    let mut approvers: Vec<Reviewer> = pr
        .reviews
        .nodes
        .iter()
        .filter(|r| r.state == "APPROVED")
        .filter_map(|r| r.author.as_ref())
        .map(|a| Reviewer {
            login: a.login.clone(),
            avatar_url: a.avatar_url.clone(),
        })
        .collect();
    // A reviewer who approved twice is still one approver.
    let mut seen = std::collections::HashSet::new();
    approvers.retain(|a| seen.insert(a.login.clone()));
    let requested_reviewers: Vec<Reviewer> = pr
        .review_requests
        .iter()
        .flat_map(|c| c.nodes.iter())
        .filter_map(|n| n.requested_reviewer.as_ref())
        .filter_map(|r| {
            Some(Reviewer {
                login: r.login.clone()?,
                avatar_url: r.avatar_url.clone().unwrap_or_default(),
            })
        })
        .collect();

    PullRequest {
        number: pr.number,
        title: pr.title,
        url: pr.url,
        is_draft: pr.is_draft,
        created_at: pr.created_at,
        updated_at: pr.updated_at,
        head_ref_name: pr.head_ref_name,
        base_ref_name: pr.base_ref_name,
        review_decision: pr.review_decision,
        mergeable: mergeable_from_state(pr.merge_state_status.as_deref()),
        // DIRTY = the merge commit cannot be created cleanly (conflicts).
        has_conflicts: pr.merge_state_status.as_deref() == Some("DIRTY"),
        // Rollup of the head commit's checks. FAILURE only; ERROR (infra) is
        // included, PENDING / EXPECTED / SUCCESS are not failures.
        pipeline_failed: pipeline == "failed",
        pipeline: pipeline.to_string(),
        author: pr
            .author
            .map(|a| Reviewer {
                login: a.login,
                avatar_url: a.avatar_url,
            })
            .unwrap_or_else(|| Reviewer {
                login: "ghost".to_string(),
                avatar_url: String::new(),
            }),
        labels: pr
            .labels
            .nodes
            .into_iter()
            .map(|l| Label {
                name: l.name,
                color: normalize_hex(&l.color),
            })
            .collect(),
        requested_reviewers,
        approvers,
        description: clip_description(pr.body),
    }
}

#[derive(Deserialize)]
struct RestPR {
    state: String,
    merged_at: Option<String>,
}

pub async fn check_merged(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> Result<bool, String> {
    let url = format!(
        "{}/repos/{}/{}/pulls/{}",
        api_endpoints(base_url).1,
        owner,
        repo,
        number
    );

    let resp = client
        .get(&url)
        .header("Authorization", format!("Bearer {}", token))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Ok(false);
    }

    let pr: RestPR = resp.json().await.map_err(|e| e.to_string())?;
    Ok(pr.state == "closed" && pr.merged_at.is_some())
}

// ── Detail view (REST) ──────────────────────────────────────────────────────

#[derive(Deserialize)]
struct RestUser {
    login: String,
    avatar_url: Option<String>,
}

impl RestUser {
    fn to_reviewer(&self) -> Reviewer {
        Reviewer {
            login: self.login.clone(),
            avatar_url: self.avatar_url.clone().unwrap_or_default(),
        }
    }
}

#[derive(Deserialize)]
struct RestHead {
    sha: String,
}

#[derive(Deserialize)]
struct RestPullDetail {
    node_id: Option<String>,
    body: Option<String>,
    created_at: String,
    user: Option<RestUser>,
    #[serde(default)]
    requested_reviewers: Vec<RestUser>,
    head: RestHead,
}

#[derive(Deserialize)]
struct RestReview {
    user: Option<RestUser>,
    state: String,
    submitted_at: Option<String>,
}

#[derive(Deserialize)]
struct RestComment {
    user: Option<RestUser>,
    created_at: String,
}

#[derive(Deserialize, Default)]
struct CheckRunsResp {
    #[serde(default)]
    check_runs: Vec<CheckRun>,
}

#[derive(Deserialize)]
struct CheckRun {
    id: u64,
    name: String,
    /// The app that reported the check: only GitHub Actions jobs can be re-run.
    #[serde(default)]
    app: Option<CheckApp>,
    status: String,
    conclusion: Option<String>,
    started_at: Option<String>,
    completed_at: Option<String>,
}

#[derive(Deserialize)]
struct CheckApp {
    slug: Option<String>,
}

#[derive(Deserialize, Default)]
struct CombinedStatus {
    #[serde(default)]
    statuses: Vec<CommitStatus>,
}

#[derive(Deserialize)]
struct CommitStatus {
    context: String,
    state: String,
}

#[derive(Deserialize, Default)]
struct WorkflowRuns {
    #[serde(default)]
    workflow_runs: Vec<WorkflowRun>,
}

#[derive(Deserialize)]
struct WorkflowRun {
    id: u64,
    conclusion: Option<String>,
}

fn rest_req(
    client: &reqwest::Client,
    method: reqwest::Method,
    url: &str,
    token: &str,
) -> reqwest::RequestBuilder {
    client
        .request(method, url)
        .header("Authorization", format!("Bearer {}", token))
        .header("Accept", "application/vnd.github+json")
}

fn map_check_run(run: &CheckRun) -> PipelineStage {
    let status = match (run.status.as_str(), run.conclusion.as_deref()) {
        ("completed", Some("success")) => "passed",
        ("completed", Some("failure" | "timed_out" | "action_required" | "startup_failure")) => {
            "failed"
        }
        // neutral / skipped / cancelled / stale: nothing to act on.
        ("completed", _) => "skipped",
        ("in_progress", _) => "running",
        // queued / pending / waiting / requested
        _ => "queued",
    };
    PipelineStage {
        name: run.name.clone(),
        status: status.to_string(),
        duration_secs: if run.status == "completed" {
            duration_between(run.started_at.as_deref(), run.completed_at.as_deref())
        } else {
            None
        },
        // For a GitHub Actions job the id of its check run is the id of the job.
        job_id: run
            .app
            .as_ref()
            .and_then(|a| a.slug.as_deref())
            .filter(|slug| *slug == "github-actions")
            .map(|_| run.id),
    }
}

fn map_commit_status(status: &CommitStatus) -> PipelineStage {
    PipelineStage {
        name: status.context.clone(),
        status: match status.state.as_str() {
            "success" => "passed",
            "failure" | "error" => "failed",
            _ => "running",
        }
        .to_string(),
        duration_secs: None,
        job_id: None,
    }
}

/// Reviewers who requested changes / approved (their latest decisive review,
/// a dismissed review clears it, a plain comment never changes it) followed by
/// the ones whose review is still requested. A re-requested reviewer counts as
/// "requested" again, whatever they said before.
fn merge_reviewers(requested: &[Reviewer], reviews: &[(Reviewer, String)]) -> Vec<ReviewerState> {
    let mut decided: Vec<(Reviewer, &'static str)> = Vec::new();
    for (user, state) in reviews {
        let pos = decided.iter().position(|(u, _)| u.login == user.login);
        let new_state = match state.as_str() {
            "APPROVED" => "approved",
            "CHANGES_REQUESTED" => "changes_requested",
            "DISMISSED" => {
                if let Some(p) = pos {
                    decided.remove(p);
                }
                continue;
            }
            _ => continue,
        };
        match pos {
            Some(p) => decided[p].1 = new_state,
            None => decided.push((user.clone(), new_state)),
        }
    }

    let is_requested = |login: &str| requested.iter().any(|r| r.login == login);
    let mut out: Vec<ReviewerState> = decided
        .into_iter()
        .filter(|(u, _)| !is_requested(&u.login))
        .map(|(u, state)| ReviewerState {
            login: u.login,
            avatar_url: u.avatar_url,
            state: state.to_string(),
        })
        .collect();
    out.extend(requested.iter().map(|r| ReviewerState {
        login: r.login.clone(),
        avatar_url: r.avatar_url.clone(),
        state: "requested".to_string(),
    }));
    out
}

/// "failed" if any stage failed, "passed" if all are done and none failed,
/// `None` while something is still queued/running (or there are no stages).
fn overall_pipeline(stages: &[PipelineStage]) -> Option<&'static str> {
    if stages.is_empty() {
        return None;
    }
    if stages.iter().any(|s| s.status == "failed") {
        return Some("failed");
    }
    if stages.iter().any(|s| s.status == "running" || s.status == "queued") {
        return None;
    }
    Some("passed")
}

fn build_activity(
    opener: Option<&str>,
    created_at: &str,
    reviews: &[RestReview],
    comments: &[RestComment],
    pipeline: Option<ActivityEvent>,
) -> Vec<ActivityEvent> {
    let mut events = vec![ActivityEvent {
        text: format!("{} opened this pull request", opener.unwrap_or("ghost")),
        time: created_at.to_string(),
    }];
    for r in reviews {
        let (Some(user), Some(time)) = (&r.user, &r.submitted_at) else { continue };
        let verb = match r.state.as_str() {
            "APPROVED" => "approved",
            "CHANGES_REQUESTED" => "requested changes",
            "COMMENTED" => "reviewed",
            _ => continue,
        };
        events.push(ActivityEvent {
            text: format!("{} {}", user.login, verb),
            time: time.clone(),
        });
    }
    for c in comments {
        events.push(ActivityEvent {
            text: format!("{} commented", c.user.as_ref().map_or("ghost", |u| u.login.as_str())),
            time: c.created_at.clone(),
        });
    }
    events.extend(pipeline);
    finalize_activity(events)
}

/// The PR itself is required; reviews, comments and checks are best effort so
/// an old GitHub Enterprise Server missing one endpoint still shows the rest.
pub async fn fetch_detail(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> Result<PrDetail, String> {
    let rest = api_endpoints(base_url).1;
    let pr_url = format!("{rest}/repos/{owner}/{repo}/pulls/{number}");
    let get = |url: String| rest_req(client, reqwest::Method::GET, &url, token);

    let pr: RestPullDetail = get_json(get(pr_url.clone())).await?;
    let sha = pr.head.sha.clone();

    let (reviews, comments, runs, statuses) = tokio::join!(
        get_json::<Vec<RestReview>>(get(format!("{pr_url}/reviews?per_page=100"))),
        get_json::<Vec<RestComment>>(get(format!(
            "{rest}/repos/{owner}/{repo}/issues/{number}/comments?per_page=100"
        ))),
        get_json::<CheckRunsResp>(get(format!(
            "{rest}/repos/{owner}/{repo}/commits/{sha}/check-runs?per_page=100"
        ))),
        get_json::<CombinedStatus>(get(format!(
            "{rest}/repos/{owner}/{repo}/commits/{sha}/status"
        ))),
    );
    let reviews = reviews.unwrap_or_default();
    let comments = comments.unwrap_or_default();
    let runs = runs.unwrap_or_default();
    let statuses = statuses.unwrap_or_default();

    let mut stages: Vec<PipelineStage> = runs.check_runs.iter().map(map_check_run).collect();
    stages.extend(statuses.statuses.iter().map(map_commit_status));

    let latest_completed = runs
        .check_runs
        .iter()
        .filter_map(|r| r.completed_at.as_deref())
        .max()
        .map(str::to_string);
    let pipeline_event = overall_pipeline(&stages).zip(latest_completed).map(|(state, time)| {
        ActivityEvent {
            text: format!("Pipeline {}", state),
            time,
        }
    });

    let requested: Vec<Reviewer> = pr.requested_reviewers.iter().map(RestUser::to_reviewer).collect();
    let decisions: Vec<(Reviewer, String)> = reviews
        .iter()
        .filter_map(|r| r.user.as_ref().map(|u| (u.to_reviewer(), r.state.clone())))
        .collect();

    Ok(PrDetail {
        description: pr.body.clone().unwrap_or_default(),
        pipeline_stages: stages,
        reviewers: merge_reviewers(&requested, &decisions),
        activity: build_activity(
            pr.user.as_ref().map(|u| u.login.as_str()),
            &pr.created_at,
            &reviews,
            &comments,
            pipeline_event,
        ),
    })
}

#[derive(Deserialize)]
struct RestViewer {
    login: String,
    name: Option<String>,
    avatar_url: Option<String>,
}

pub async fn fetch_viewer(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
) -> Result<Viewer, String> {
    let url = format!("{}/user", api_endpoints(base_url).1);
    let v: RestViewer = get_json(rest_req(client, reqwest::Method::GET, &url, token)).await?;
    Ok(Viewer::new(v.login, v.name, v.avatar_url.unwrap_or_default()))
}

// ── Actions ─────────────────────────────────────────────────────────────────

const MARK_READY_MUTATION: &str = r#"
mutation MarkReady($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { id } }
}
"#;

/// Re-runs one GitHub Actions job (and the jobs that depend on it). The run must be finished.
pub async fn retry_job(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
    owner: &str,
    repo: &str,
    job_id: u64,
) -> Result<(), String> {
    let (_, rest) = api_endpoints(base_url);
    let url = format!("{rest}/repos/{owner}/{repo}/actions/jobs/{job_id}/rerun");
    send_checked(rest_req(client, reqwest::Method::POST, &url, token)).await.map(|_| ())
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
    let (graphql, rest) = api_endpoints(base_url);
    let pr_url = format!("{rest}/repos/{owner}/{repo}/pulls/{number}");
    let empty = serde_json::json!({});

    match action {
        PrAction::Approve => {
            send_checked(
                rest_req(client, Method::POST, &format!("{pr_url}/reviews"), token)
                    .json(&serde_json::json!({ "event": "APPROVE" })),
            )
            .await?;
        }
        // No merge_method: the repository's default applies.
        PrAction::Merge => {
            send_checked(rest_req(client, Method::PUT, &format!("{pr_url}/merge"), token).json(&empty))
                .await?;
        }
        // GitHub has no rebase of the head branch: "Update branch" merges the
        // target into it, which is the closest equivalent.
        PrAction::Rebase => {
            send_checked(
                rest_req(client, Method::PUT, &format!("{pr_url}/update-branch"), token).json(&empty),
            )
            .await?;
        }
        PrAction::RetryPipeline => {
            let pr: RestPullDetail = get_json(rest_req(client, Method::GET, &pr_url, token)).await?;
            let runs: WorkflowRuns = get_json(rest_req(
                client,
                Method::GET,
                &format!(
                    "{rest}/repos/{owner}/{repo}/actions/runs?head_sha={}&per_page=50",
                    pr.head.sha
                ),
                token,
            ))
            .await?;
            let failed: Vec<u64> = runs
                .workflow_runs
                .iter()
                .filter(|r| matches!(r.conclusion.as_deref(), Some("failure" | "timed_out")))
                .map(|r| r.id)
                .collect();
            if failed.is_empty() {
                return Err(
                    "No failed GitHub Actions run to retry for this pull request (only GitHub Actions can be retried from here)"
                        .to_string(),
                );
            }
            let mut first_error = None;
            let mut any_ok = false;
            for id in failed {
                let url = format!("{rest}/repos/{owner}/{repo}/actions/runs/{id}/rerun-failed-jobs");
                match send_checked(rest_req(client, Method::POST, &url, token)).await {
                    Ok(_) => any_ok = true,
                    Err(e) => {
                        first_error.get_or_insert(e);
                    }
                }
            }
            if !any_ok {
                return Err(first_error.unwrap_or_else(|| "Could not retry the pipeline".to_string()));
            }
        }
        PrAction::MarkReady => {
            let pr: RestPullDetail = get_json(rest_req(client, Method::GET, &pr_url, token)).await?;
            let node_id = pr
                .node_id
                .ok_or_else(|| "This GitHub server did not return the pull request node id".to_string())?;
            let resp: serde_json::Value = get_json(
                client
                    .post(&graphql)
                    .header("Authorization", format!("Bearer {}", token))
                    .json(&serde_json::json!({
                        "query": MARK_READY_MUTATION,
                        "variables": { "id": node_id },
                    })),
            )
            .await?;
            if let Some(errors) = resp.get("errors").and_then(|e| e.as_array()) {
                if !errors.is_empty() {
                    return Err(errors
                        .iter()
                        .filter_map(|e| e.get("message").and_then(|m| m.as_str()))
                        .collect::<Vec<_>>()
                        .join(", "));
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(login: &str) -> Reviewer {
        Reviewer { login: login.into(), avatar_url: format!("https://a/{login}") }
    }

    fn run(status: &str, conclusion: Option<&str>) -> CheckRun {
        CheckRun {
            id: 99,
            app: Some(CheckApp { slug: Some("github-actions".into()) }),
            name: "build".into(),
            status: status.into(),
            conclusion: conclusion.map(str::to_string),
            started_at: Some("2026-01-01T10:00:00Z".into()),
            completed_at: Some("2026-01-01T10:00:42Z".into()),
        }
    }

    #[test]
    fn only_github_actions_checks_can_be_replayed_on_their_own() {
        // The id of a GitHub Actions check run is the id of the job to re-run.
        assert_eq!(map_check_run(&run("completed", Some("failure"))).job_id, Some(99));

        // A check reported by another app (or with no app) has no job to re-run.
        let mut other = run("completed", Some("failure"));
        other.app = Some(CheckApp { slug: Some("circleci-checks".into()) });
        assert_eq!(map_check_run(&other).job_id, None);
        let mut anonymous = run("completed", Some("failure"));
        anonymous.app = None;
        assert_eq!(map_check_run(&anonymous).job_id, None);

        // Nor does a commit status.
        let status = CommitStatus { context: "ci/jenkins".into(), state: "failure".into() };
        assert_eq!(map_commit_status(&status).job_id, None);
    }

    #[test]
    fn check_run_json_with_and_without_app_parses() {
        let with: CheckRun = serde_json::from_value(serde_json::json!({
            "id": 5, "name": "lint", "status": "completed", "conclusion": "success",
            "started_at": null, "completed_at": null,
            "app": { "slug": "github-actions", "name": "GitHub Actions" }
        }))
        .expect("check run with an app must parse");
        assert_eq!(map_check_run(&with).job_id, Some(5));

        let without: CheckRun = serde_json::from_value(serde_json::json!({
            "id": 6, "name": "lint", "status": "queued", "conclusion": null
        }))
        .expect("check run without an app must parse");
        assert_eq!(map_check_run(&without).job_id, None);
    }

    #[test]
    fn rollup_maps_to_pipeline_state() {
        assert_eq!(pipeline_from_rollup(Some("SUCCESS")), "passed");
        assert_eq!(pipeline_from_rollup(Some("FAILURE")), "failed");
        assert_eq!(pipeline_from_rollup(Some("ERROR")), "failed");
        assert_eq!(pipeline_from_rollup(Some("PENDING")), "running");
        assert_eq!(pipeline_from_rollup(Some("EXPECTED")), "running");
        assert_eq!(pipeline_from_rollup(None), "none");
        assert_eq!(pipeline_from_rollup(Some("WHATEVER")), "none");
    }

    #[test]
    fn check_run_status_mapping() {
        for (status, conclusion, expected) in [
            ("completed", Some("success"), "passed"),
            ("completed", Some("failure"), "failed"),
            ("completed", Some("timed_out"), "failed"),
            ("completed", Some("cancelled"), "skipped"),
            ("completed", Some("skipped"), "skipped"),
            ("completed", Some("neutral"), "skipped"),
            ("in_progress", None, "running"),
            ("queued", None, "queued"),
            ("waiting", None, "queued"),
        ] {
            assert_eq!(map_check_run(&run(status, conclusion)).status, expected, "{status}/{conclusion:?}");
        }
    }

    #[test]
    fn check_run_duration_only_when_completed() {
        assert_eq!(map_check_run(&run("completed", Some("success"))).duration_secs, Some(42));
        assert_eq!(map_check_run(&run("in_progress", None)).duration_secs, None);
    }

    #[test]
    fn commit_status_mapping() {
        let s = |state: &str| map_commit_status(&CommitStatus { context: "ci".into(), state: state.into() }).status;
        assert_eq!(s("success"), "passed");
        assert_eq!(s("failure"), "failed");
        assert_eq!(s("error"), "failed");
        assert_eq!(s("pending"), "running");
    }

    #[test]
    fn reviewers_keep_latest_decisive_review() {
        let reviews = vec![
            (user("ada"), "CHANGES_REQUESTED".to_string()),
            (user("marc"), "APPROVED".to_string()),
            (user("ada"), "APPROVED".to_string()),
            (user("marc"), "COMMENTED".to_string()),
        ];
        let out = merge_reviewers(&[], &reviews);
        assert_eq!(out.len(), 2);
        assert_eq!((out[0].login.as_str(), out[0].state.as_str()), ("ada", "approved"));
        assert_eq!((out[1].login.as_str(), out[1].state.as_str()), ("marc", "approved"));
    }

    #[test]
    fn dismissed_review_clears_the_decision() {
        let reviews = vec![
            (user("ada"), "APPROVED".to_string()),
            (user("ada"), "DISMISSED".to_string()),
        ];
        assert!(merge_reviewers(&[], &reviews).is_empty());
    }

    #[test]
    fn requested_reviewers_follow_decided_ones_and_override_them() {
        let reviews = vec![
            (user("ada"), "APPROVED".to_string()),
            (user("marc"), "CHANGES_REQUESTED".to_string()),
        ];
        // marc was asked to look again, sana never answered.
        let out = merge_reviewers(&[user("marc"), user("sana")], &reviews);
        let flat: Vec<_> = out.iter().map(|r| (r.login.as_str(), r.state.as_str())).collect();
        assert_eq!(
            flat,
            vec![("ada", "approved"), ("marc", "requested"), ("sana", "requested")]
        );
    }

    #[test]
    fn overall_pipeline_rules() {
        let st = |s: &str| PipelineStage { name: "x".into(), status: s.into(), duration_secs: None, job_id: None };
        assert_eq!(overall_pipeline(&[]), None);
        assert_eq!(overall_pipeline(&[st("passed"), st("skipped")]), Some("passed"));
        assert_eq!(overall_pipeline(&[st("passed"), st("failed"), st("running")]), Some("failed"));
        assert_eq!(overall_pipeline(&[st("passed"), st("running")]), None);
    }

    #[test]
    fn activity_covers_opening_reviews_comments_and_pipeline() {
        let reviews = vec![
            RestReview { user: Some(RestUser { login: "marc".into(), avatar_url: None }), state: "APPROVED".into(), submitted_at: Some("2026-01-02T10:00:00Z".into()) },
            RestReview { user: Some(RestUser { login: "x".into(), avatar_url: None }), state: "PENDING".into(), submitted_at: None },
        ];
        let comments = vec![RestComment { user: None, created_at: "2026-01-03T10:00:00Z".into() }];
        let pipe = Some(ActivityEvent { text: "Pipeline failed".into(), time: "2026-01-01T12:00:00Z".into() });
        let out = build_activity(Some("ada"), "2026-01-01T09:00:00Z", &reviews, &comments, pipe);
        let texts: Vec<_> = out.iter().map(|e| e.text.as_str()).collect();
        assert_eq!(
            texts,
            vec!["ada opened this pull request", "Pipeline failed", "marc approved", "ghost commented"]
        );
    }

    #[test]
    fn endpoints_differ_between_github_com_and_enterprise() {
        assert_eq!(
            api_endpoints("https://github.com"),
            ("https://api.github.com/graphql".into(), "https://api.github.com".into())
        );
        assert_eq!(
            api_endpoints("https://github.sinequa.com/"),
            (
                "https://github.sinequa.com/api/graphql".into(),
                "https://github.sinequa.com/api/v3".into()
            )
        );
    }

    #[test]
    fn merge_state_maps_to_tri_state() {
        assert_eq!(mergeable_from_state(Some("CLEAN")), Some(true));
        assert_eq!(mergeable_from_state(Some("HAS_HOOKS")), Some(true));
        for s in ["BEHIND", "BLOCKED", "DIRTY", "DRAFT", "UNSTABLE"] {
            assert_eq!(mergeable_from_state(Some(s)), Some(false), "{s}");
        }
        assert_eq!(mergeable_from_state(Some("UNKNOWN")), None);
        assert_eq!(mergeable_from_state(None), None);
    }

    fn pr_with_state(state: serde_json::Value) -> PullRequest {
        map_pr(
            serde_json::from_value::<GqlPR>(serde_json::json!({
                "number": 1, "title": "t", "url": "u",
                "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "2026-01-01T00:00:00Z",
                "headRefName": "feat", "baseRefName": "develop",
                "reviewDecision": null, "mergeStateStatus": state, "author": null,
                "labels": { "nodes": [] }, "reviews": { "nodes": [] }
            }))
            .expect("fixture must parse"),
        )
    }

    #[test]
    fn dirty_state_means_conflicts() {
        assert!(pr_with_state(serde_json::json!("DIRTY")).has_conflicts);
        for s in ["CLEAN", "BLOCKED", "BEHIND", "UNKNOWN"] {
            assert!(!pr_with_state(serde_json::json!(s)).has_conflicts, "{s}");
        }
        assert!(!pr_with_state(serde_json::Value::Null).has_conflicts);
    }

    #[test]
    fn review_requests_keep_users_and_skip_teams() {
        let pr = map_pr(
            serde_json::from_value::<GqlPR>(serde_json::json!({
                "number": 1, "title": "t", "url": "u",
                "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "2026-01-01T00:00:00Z",
                "headRefName": "feat", "baseRefName": "develop",
                "reviewDecision": null, "mergeStateStatus": null, "author": null,
                "labels": { "nodes": [] }, "reviews": { "nodes": [] },
                "reviewRequests": { "nodes": [
                    { "requestedReviewer": { "login": "ada", "avatarUrl": "a.png" } },
                    { "requestedReviewer": {} },
                    { "requestedReviewer": null }
                ] }
            }))
            .expect("fixture must parse"),
        );
        assert_eq!(pr.requested_reviewers.len(), 1);
        assert_eq!(pr.requested_reviewers[0].login, "ada");
    }

    fn pr_with_rollup(commits: serde_json::Value) -> PullRequest {
        map_pr(
            serde_json::from_value::<GqlPR>(serde_json::json!({
                "number": 1, "title": "t", "url": "u",
                "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "2026-01-01T00:00:00Z",
                "headRefName": "feat", "baseRefName": "develop",
                "reviewDecision": null, "mergeStateStatus": null, "author": null,
                "commits": commits,
                "labels": { "nodes": [] }, "reviews": { "nodes": [] }
            }))
            .expect("fixture must parse"),
        )
    }

    fn rollup(state: serde_json::Value) -> serde_json::Value {
        serde_json::json!({ "nodes": [{ "commit": { "statusCheckRollup": { "state": state } } }] })
    }

    #[test]
    fn pipeline_failed_on_failure_or_error_only() {
        for (s, expected) in [
            ("FAILURE", true),
            ("ERROR", true),
            ("SUCCESS", false),
            ("PENDING", false),
            ("EXPECTED", false),
        ] {
            assert_eq!(pr_with_rollup(rollup(serde_json::json!(s))).pipeline_failed, expected, "{s}");
        }
    }

    #[test]
    fn missing_rollup_is_not_a_failure() {
        assert!(!pr_with_rollup(serde_json::Value::Null).pipeline_failed);
        assert!(!pr_with_rollup(serde_json::json!({ "nodes": [] })).pipeline_failed);
        assert!(!pr_with_rollup(
            serde_json::json!({ "nodes": [{ "commit": { "statusCheckRollup": null } }] })
        )
        .pipeline_failed);
    }
}
