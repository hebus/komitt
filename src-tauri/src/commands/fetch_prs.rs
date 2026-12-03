use tauri::command;

use crate::providers::common::{make_client, repo_error, PrAction, PrDetail, Viewer};
use crate::providers::{github, gitlab, Provider, RepoPRs};

#[command]
pub async fn fetch_repo_prs(
    provider: Option<Provider>,
    owner: String,
    repo: String,
    token: String,
    base_url: String,
) -> Result<RepoPRs, String> {
    let provider = provider.unwrap_or_default();
    let repo_name = format!("{}/{}", owner, repo);

    if token.is_empty() {
        return Ok(repo_error(
            repo_name,
            format!("{} token not configured", provider.label()),
        ));
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    let result = match provider {
        Provider::Github | Provider::GithubCom => github::fetch_prs(&client, base, &token, &owner, &repo).await,
        Provider::Gitlab => gitlab::fetch_prs(&client, base, &token, &owner, &repo).await,
    };

    // The frontend reads failures from `RepoPRs.error`, never from a rejected
    // promise — keep that invariant in this single place.
    Ok(match result {
        Ok(prs) => RepoPRs {
            repo: repo_name,
            prs,
            error: None,
            last_updated: Some(chrono::Utc::now().to_rfc3339()),
        },
        Err(e) => repo_error(repo_name, e),
    })
}

#[command]
pub async fn check_pr_merged(
    provider: Option<Provider>,
    owner: String,
    repo: String,
    number: u64,
    token: String,
    base_url: String,
) -> Result<bool, String> {
    if token.is_empty() {
        return Ok(false);
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    match provider.unwrap_or_default() {
        Provider::Github | Provider::GithubCom => github::check_merged(&client, base, &token, &owner, &repo, number).await,
        Provider::Gitlab => gitlab::check_merged(&client, base, &token, &owner, &repo, number).await,
    }
}

/// Description, pipeline stages, reviewer states and activity of one PR/MR.
#[command]
pub async fn fetch_pr_detail(
    provider: Option<Provider>,
    owner: String,
    repo: String,
    number: u64,
    token: String,
    base_url: String,
) -> Result<PrDetail, String> {
    let provider = provider.unwrap_or_default();
    if token.is_empty() {
        return Err(format!("{} token not configured", provider.label()));
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    match provider {
        Provider::Github | Provider::GithubCom => {
            github::fetch_detail(&client, base, &token, &owner, &repo, number).await
        }
        Provider::Gitlab => gitlab::fetch_detail(&client, base, &token, &owner, &repo, number).await,
    }
}

/// `action`: "approve" | "merge" | "rebase" | "retry_pipeline" | "mark_ready".
#[command]
pub async fn run_pr_action(
    provider: Option<Provider>,
    owner: String,
    repo: String,
    number: u64,
    action: String,
    token: String,
    base_url: String,
) -> Result<(), String> {
    let action = PrAction::parse(&action)?;
    let provider = provider.unwrap_or_default();
    if token.is_empty() {
        return Err(format!("{} token not configured", provider.label()));
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    match provider {
        Provider::Github | Provider::GithubCom => {
            github::run_action(&client, base, &token, &owner, &repo, number, action).await
        }
        Provider::Gitlab => {
            gitlab::run_action(&client, base, &token, &owner, &repo, number, action).await
        }
    }
}

/// Replays one job of a pipeline on its own (GitLab job retry, GitHub Actions job re-run).
#[command]
pub async fn retry_pipeline_job(
    provider: Option<Provider>,
    owner: String,
    repo: String,
    job_id: u64,
    token: String,
    base_url: String,
) -> Result<(), String> {
    let provider = provider.unwrap_or_default();
    if token.is_empty() {
        return Err(format!("{} token not configured", provider.label()));
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    match provider {
        Provider::Github | Provider::GithubCom => {
            github::retry_job(&client, base, &token, &owner, &repo, job_id).await
        }
        Provider::Gitlab => gitlab::retry_job(&client, base, &token, &owner, &repo, job_id).await,
    }
}

/// The account a token belongs to.
#[command]
pub async fn fetch_viewer(
    provider: Option<Provider>,
    token: String,
    base_url: String,
) -> Result<Viewer, String> {
    if token.is_empty() {
        return Err("token not configured".to_string());
    }

    let client = make_client()?;
    let base = base_url.trim_end_matches('/');

    match provider.unwrap_or_default() {
        Provider::Github | Provider::GithubCom => github::fetch_viewer(&client, base, &token).await,
        Provider::Gitlab => gitlab::fetch_viewer(&client, base, &token).await,
    }
}

#[command]
pub async fn open_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(url, None::<String>)
        .map_err(|e| e.to_string())
}
