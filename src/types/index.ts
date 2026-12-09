/** "github" is a GitHub Enterprise instance, "githubcom" is github.com itself. */
export type Provider = "github" | "githubcom" | "gitlab";

/** Web URL of github.com, the fixed "instance" of the `githubcom` provider. */
export const GITHUB_COM_URL = "https://github.com";

export function providerLabel(provider: Provider): string {
  switch (provider) {
    case "gitlab":
      return "GitLab";
    case "githubcom":
      return "GitHub.com";
    default:
      return "GitHub";
  }
}

/** What a highlight pattern is matched against. */
export type HighlightTarget = "title" | "labels" | "both";

/** A sidebar highlight: PRs whose title and/or labels match get `color` as their row background. */
export interface Highlight {
  id: string;
  pattern: string;
  /** Where to look for `pattern`: the title (default), the label names, or either. */
  target: HighlightTarget;
  /** `false`: case-insensitive "contains". `true`: `pattern` is a regular expression. */
  regex: boolean;
  /** Any CSS colour, typically an rgba() with some transparency. */
  color: string;
  /** Percent of the colour as written: 100 leaves it alone, less fades it, more brightens it. */
  intensity: number;
  /** Text colour of the row: automatic (theme text, black or white for contrast) or `textTone`. */
  textAuto: boolean;
  /** Manual text colour as a grey level: 0 is black, 100 is white. */
  textTone: number;
}

export interface Config {
  githubToken: string;
  githubUrl: string;
  /** Token for github.com (fixed URL, no instance field). */
  githubComToken: string;
  gitlabToken: string;
  gitlabUrl: string;
  refreshInterval: number;
  repositories: RepositoryConfig[];
  /** Ordered, the first matching rule wins. */
  highlights: Highlight[];
  /** Dashboard columns in display order; the first is the root column. May be empty (see `withRoot`). */
  columns: ColumnConfig[];
}

/** A dashboard column (kanban style). */
export interface ColumnConfig {
  id: string;
  name: string;
}

export const ROOT_COLUMN_ID = "root";

export interface RepositoryConfig {
  id: string;
  provider: Provider;
  /** GitHub: the owner. GitLab: the full namespace path, e.g. "sinequa/rnd". */
  owner: string;
  name: string;
  label?: string;
  /** Dashboard column; absent or unknown: the root column. */
  columnId?: string;
}

/** Token and base URL of the source a given repository belongs to. */
export function providerCreds(config: Config, repo: RepositoryConfig) {
  switch (repo.provider) {
    case "gitlab":
      return { token: config.gitlabToken, baseUrl: config.gitlabUrl };
    case "githubcom":
      return { token: config.githubComToken, baseUrl: GITHUB_COM_URL };
    default:
      return { token: config.githubToken, baseUrl: config.githubUrl };
  }
}

export function repoWebUrl(baseUrl: string, repo: RepositoryConfig): string {
  return repo.provider === "gitlab"
    ? `${baseUrl}/${repo.owner}/${repo.name}/-/merge_requests`
    : `${baseUrl}/${repo.owner}/${repo.name}/pulls`;
}

/** Home page of the repository on its provider's website. */
export function repoHomeUrl(baseUrl: string, repo: RepositoryConfig): string {
  return `${baseUrl}/${repo.owner}/${repo.name}`;
}

/** "PR" on GitHub, "MR" on GitLab — used in badges, toasts and empty states. */
export function prTerm(provider: Provider): "PR" | "MR" {
  return provider === "gitlab" ? "MR" : "PR";
}

/** GitLab writes merge request numbers as !123, GitHub as #123. */
export function prPrefix(provider: Provider): "!" | "#" {
  return provider === "gitlab" ? "!" : "#";
}

export interface Label {
  name: string;
  color: string;
}

export interface Reviewer {
  login: string;
  avatarUrl: string;
}

export type ReviewDecision =
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "REVIEW_REQUIRED"
  | null;

export type PipelineState = "passed" | "failed" | "running" | "none";

export type StageStatus = "passed" | "failed" | "running" | "queued" | "skipped";

export interface PipelineStage {
  name: string;
  status: StageStatus;
  durationSecs: number | null;
  /** Id of the job on the host when it can be replayed on its own; `null` when it can't. */
  jobId: number | null;
}

export type ReviewerStateKind = "approved" | "requested" | "changes_requested";

export interface ReviewerState {
  login: string;
  avatarUrl: string;
  state: ReviewerStateKind;
}

export interface ActivityEvent {
  text: string;
  /** ISO 8601, oldest first in the list. */
  time: string;
}

/** What the list query does not carry: fetched when a PR/MR is selected. */
export interface PrDetail {
  description: string;
  pipelineStages: PipelineStage[];
  reviewers: ReviewerState[];
  activity: ActivityEvent[];
}

export type PrAction = "approve" | "merge" | "rebase" | "retry_pipeline" | "mark_ready";

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  headRefName: string;
  baseRefName: string;
  reviewDecision: ReviewDecision;
  /** true: can be merged now · false: blocked · null: host still computing it. */
  mergeable: boolean | null;
  /** The branch has conflicts with its target (GitLab `conflicts`, GitHub `DIRTY`). */
  hasConflicts: boolean;
  /** The latest pipeline / checks on the head commit failed (GitLab `FAILED`, GitHub `FAILURE`/`ERROR`). */
  pipelineFailed: boolean;
  /** State of the latest pipeline / checks on the head commit. */
  pipeline: PipelineState;
  author: Reviewer;
  labels: Label[];
  requestedReviewers: Reviewer[];
  approvers: Reviewer[];
  /** Start of the description, for the search only (a ticket id may only be there). */
  description?: string;
}

export interface RepoPRs {
  repo: string;
  prs: PullRequest[];
  error: string | null;
  lastUpdated: string | null;
}

/** `todo`: waiting for the signed-in user's review (see `needsMyReview` in lib/pr.ts). */
export type FilterStatus = "all" | "conflicts" | "pending" | "mergeable" | "todo";

export interface PREvent {
  type: "new_pr" | "merged";
  provider: Provider;
  repo: string;
  prNumber: number;
  prTitle: string;
  url: string;
}

/** An "upmerge" PR/MR propagates a maintenance branch into a newer one to
 *  resolve conflicts. Detected from the source branch name or the title. */
export function isUpmerge(pr: Pick<PullRequest, "headRefName" | "title">): boolean {
  const has = (s: string) => s.toLowerCase().replace(/[-_ ]/g, "").includes("upmerge");
  return has(pr.headRefName) || has(pr.title);
}

export function generateId(): string {
  return Math.random().toString(36).slice(2, 9);
}

export interface StoredNotification {
  id: string;
  event: PREvent;
  timestamp: string;
  read: boolean;
}

export function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / 604800)}w ago`;
}

export type BranchKind = "develop" | "release" | "other";

export function branchKind(branch: string): BranchKind {
  if (branch === "develop") return "develop";
  if (/^release\//.test(branch)) return "release";
  return "other";
}

function releaseVersionKey(branch: string): number[] {
  const version = branch.slice("release/".length);
  return version.split(/[.\-_]/).map((part) => {
    const n = parseInt(part, 10);
    return Number.isNaN(n) ? -1 : n;
  });
}

const BRANCH_KIND_ORDER: Record<BranchKind, number> = { develop: 0, release: 1, other: 2 };

/** Sorts target branches: develop first, then release/x by version descending, then the rest alphabetically. */
export function compareBranches(a: string, b: string): number {
  const kindA = branchKind(a);
  const kindB = branchKind(b);
  if (kindA !== kindB) return BRANCH_KIND_ORDER[kindA] - BRANCH_KIND_ORDER[kindB];

  if (kindA === "release") {
    const versionA = releaseVersionKey(a);
    const versionB = releaseVersionKey(b);
    const length = Math.max(versionA.length, versionB.length);
    for (let i = 0; i < length; i++) {
      const diff = (versionB[i] ?? 0) - (versionA[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  return a.localeCompare(b);
}
