import type {
  Config,
  FilterStatus,
  PrAction,
  PipelineState,
  PullRequest,
  RepositoryConfig,
  StageStatus,
} from "../types";
import { compareBranches, prPrefix, prTerm, providerCreds } from "../types";

/** One PR/MR with the context of the repository it belongs to. */
export interface Item {
  /** Unique across repositories: `${repo.id}#${number}`. */
  key: string;
  repo: RepositoryConfig;
  repoLabel: string;
  pr: PullRequest;
  token: string;
  baseUrl: string;
  /** Login of the signed-in user on this repository's host; `null` until known. */
  viewerLogin: string | null;
}

export function itemKey(repo: RepositoryConfig, number: number): string {
  return `${repo.id}#${number}`;
}

export function makeItem(
  config: Config,
  repo: RepositoryConfig,
  pr: PullRequest,
  viewerLogin: string | null = null,
): Item {
  const { token, baseUrl } = providerCreds(config, repo);
  return {
    key: itemKey(repo, pr.number),
    repo,
    repoLabel: repo.label ?? `${repo.owner}/${repo.name}`,
    pr,
    token,
    baseUrl,
    viewerLogin,
  };
}

/** "!412" on GitLab, "#412" on GitHub. */
export function prKey(item: Item): string {
  return `${prPrefix(item.repo.provider)}${item.pr.number}`;
}

export function prTermLong(item: Item): string {
  return prTerm(item.repo.provider) === "MR" ? "Merge request" : "Pull request";
}

// ── Visual state ────────────────────────────────────────────────────────────

/** Matches the `--k-<kind>-bg/fg` and `--s-<kind>` tokens. */
export type Kind = "draft" | "conflict" | "failed" | "running" | "ok" | "pending";

export function pipelineState(pr: PullRequest): PipelineState {
  // Older cached payloads only carry the boolean.
  return pr.pipeline ?? (pr.pipelineFailed ? "failed" : "none");
}

export function isApproved(pr: PullRequest): boolean {
  return pr.reviewDecision === "APPROVED";
}

export function kindOf(pr: PullRequest): Kind {
  if (pr.isDraft) return "draft";
  if (pr.hasConflicts) return "conflict";
  const pipe = pipelineState(pr);
  if (pipe === "failed") return "failed";
  if (pipe === "running") return "running";
  if (isApproved(pr)) return "ok";
  return "pending";
}

export function chipText(pr: PullRequest): string {
  const kind = kindOf(pr);
  switch (kind) {
    case "draft":
      return "Draft";
    case "conflict":
      return "Conflicts";
    case "failed":
      return "Failed";
    case "running":
      return "Running";
    case "ok":
      // Approved is not always mergeable (blocked by branch protection, behind…).
      return pr.mergeable === true ? "Mergeable" : "Approved";
    default:
      return pr.reviewDecision === "CHANGES_REQUESTED" ? "Changes requested" : "Pending";
  }
}

export function kindVars(kind: Kind): { bg: string; fg: string } {
  return { bg: `var(--k-${kind}-bg)`, fg: `var(--k-${kind}-fg)` };
}

export function stageKind(status: StageStatus): Kind {
  switch (status) {
    case "passed":
      return "ok";
    case "failed":
      return "failed";
    case "running":
      return "running";
    default:
      return "draft";
  }
}

export const STAGE_LABEL: Record<StageStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  running: "Running",
  queued: "Queued",
  skipped: "Skipped",
};

// ── Tabs ────────────────────────────────────────────────────────────────────

export interface TabDef {
  id: FilterStatus;
  label: string;
  /** Badge colour (a `--k-<kind>` token); absent = no badge. */
  badge?: Kind;
}

export const TABS: TabDef[] = [
  { id: "all", label: "All" },
  { id: "todo", label: "To do", badge: "running" },
  { id: "conflicts", label: "Conflicts", badge: "failed" },
  { id: "pending", label: "Pending", badge: "pending" },
  { id: "mergeable", label: "Mergeable", badge: "ok" },
];

const sameLogin = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The signed-in user is asked to review this PR/MR and has not approved it yet. Their own PRs,
 *  drafts and ones they already approved are not a to-do. */
export function needsMyReview(item: Item): boolean {
  const { pr, viewerLogin: me } = item;
  if (!me || pr.isDraft || sameLogin(pr.author.login, me)) return false;
  if (!pr.requestedReviewers.some((r) => sameLogin(r.login, me))) return false;
  return !pr.approvers.some((r) => sameLogin(r.login, me));
}

export function matchesFilter(item: Item, filter: FilterStatus): boolean {
  const { pr } = item;
  switch (filter) {
    case "all":
      return true;
    case "todo":
      return needsMyReview(item);
    // Pending = not a draft and still waiting for review.
    case "pending":
      return !pr.isDraft && pr.reviewDecision !== "APPROVED";
    case "mergeable":
      return pr.mergeable === true;
    case "conflicts":
      return pr.hasConflicts;
  }
}

export function countFor(items: Item[], tab: FilterStatus): number {
  return items.filter((i) => matchesFilter(i, tab)).length;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `#29564` or `#ES-29564`: a ticket id in the title, the branch names or the description. The whole id
 *  has to be there, as a word of its own (`#29` matches neither "v29" nor "ES-295"), and it may carry a
 *  project key in front (`ES-29564` for `#29564`). */
function mentionsTicket(item: Item, ref: string): boolean {
  const { pr } = item;
  const text = [pr.title, pr.headRefName, pr.baseRefName, pr.description ?? ""].join("\n").toLowerCase();
  return new RegExp(`(?:^|[^a-z0-9])(?:[a-z][a-z0-9]*[-_])?${escapeRegExp(ref.toLowerCase())}(?![a-z0-9])`).test(text);
}

function matchesTerm(item: Item, term: string): boolean {
  const { pr } = item;
  // `!412`: the number of the PR/MR (on GitHub too, whose own prefix is `#`). The whole number, so `!41` does not match 412.
  if (term.startsWith("!")) {
    const number = term.slice(1);
    return !number || String(pr.number) === number;
  }
  if (term.startsWith("#")) {
    const ref = term.slice(1);
    return !ref || mentionsTicket(item, ref);
  }
  const hay = [prKey(item), String(pr.number), pr.title, pr.author.login, pr.baseRefName, pr.headRefName, item.repoLabel]
    .join(" ")
    .toLowerCase();
  return hay.includes(term.toLowerCase());
}

/** Words separated by spaces, all of which must match: plain text anywhere in the row, `!123` the PR/MR
 *  number, `#ES-123` a ticket id mentioned by the PR/MR. */
export function matchesSearch(item: Item, query: string): boolean {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => matchesTerm(item, term));
}

// ── Grouping ────────────────────────────────────────────────────────────────

export interface BranchGroup {
  name: string;
  items: Item[];
}

export function groupByBranch(items: Item[]): BranchGroup[] {
  const map = new Map<string, Item[]>();
  for (const item of items) {
    const list = map.get(item.pr.baseRefName) ?? [];
    list.push(item);
    map.set(item.pr.baseRefName, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => compareBranches(a[0], b[0]))
    .map(([name, list]) => ({ name, items: list }));
}

/** Order of the segments in the repository status bar. */
export const SEGMENT_KINDS: Kind[] = ["ok", "pending", "running", "failed", "conflict", "draft"];

// ── Main action ─────────────────────────────────────────────────────────────

export interface ActionDef {
  action: PrAction | null;
  label: string;
  enabled: boolean;
  /** Merge needs a second click: it cannot be undone. */
  confirm?: boolean;
}

export function actionFor(item: Item): ActionDef {
  const { pr, repo } = item;
  if (pr.isDraft) return { action: "mark_ready", label: "Mark as ready", enabled: true };
  if (pr.hasConflicts) {
    // GitHub has no rebase endpoint, only "Update branch".
    return {
      action: "rebase",
      label: repo.provider === "gitlab" ? "Rebase" : "Update branch",
      enabled: true,
    };
  }
  const pipe = pipelineState(pr);
  if (pipe === "failed") return { action: "retry_pipeline", label: "Retry pipeline", enabled: true };
  if (pipe === "running") return { action: null, label: "Pipeline running…", enabled: false };
  if (!isApproved(pr)) return { action: "approve", label: "Approve", enabled: true };
  if (pr.mergeable === false) return { action: null, label: "Blocked", enabled: false };
  return { action: "merge", label: "Merge", enabled: true, confirm: true };
}

/** A step of the menu next to the main action. */
export interface MenuAction {
  action: PrAction;
  label: string;
  enabled: boolean;
  /** Why it is disabled. */
  reason?: string;
  /** Needs a second click (merge cannot be undone). */
  confirm?: boolean;
}

/** The other steps the PR can take besides its main action, so a PR that needs no approval can be
 *  merged right away. "Approve" is always offered (the host decides whether it still applies);
 *  a draft has nothing else besides its main "Mark as ready". */
export function otherActions(item: Item): MenuAction[] {
  const { pr, repo } = item;
  const approve: MenuAction = { action: "approve", label: "Approve", enabled: true };
  if (pr.isDraft) return [approve];
  const main = actionFor(item).action;
  const pipe = pipelineState(pr);
  const list: MenuAction[] = [approve];

  const blocked = pr.hasConflicts
    ? "Has conflicts"
    : pipe === "running"
      ? "Pipeline running"
      : pr.mergeable === false
        ? "Blocked by the host"
        : undefined;
  list.push({ action: "merge", label: "Merge", enabled: !blocked, reason: blocked, confirm: true });

  list.push({
    action: "rebase",
    label: repo.provider === "gitlab" ? "Rebase" : "Update branch",
    enabled: true,
  });

  if (pipe === "failed") list.push({ action: "retry_pipeline", label: "Retry pipeline", enabled: true });

  return list.filter((a) => a.action !== main);
}

export function actionToast(action: PrAction, item: Item): string {
  const k = prKey(item);
  switch (action) {
    case "mark_ready":
      return `${k} is ready for review`;
    case "rebase":
      return item.repo.provider === "gitlab"
        ? `Rebasing ${k} onto ${item.pr.baseRefName}`
        : `Updating ${k} from ${item.pr.baseRefName}`;
    case "retry_pipeline":
      return `Pipeline restarted for ${k}`;
    case "approve":
      return `You approved ${k}`;
    case "merge":
      return `${k} merged into ${item.pr.baseRefName}`;
  }
}

// ── Avatars ─────────────────────────────────────────────────────────────────

/** Number of avatar colours; the palette itself lives in styles/tokens.css (--av-N-bg / --av-N-fg),
 *  one per theme, so it follows dark/light. */
const AVATAR_COLOR_COUNT = 6;

/** GitLab group/project access tokens act as users named `group_<id>_bot_<hash>` / `project_<id>_bot_<hash>`. */
const GITLAB_TOKEN_BOT = /^(group|project)_\d+_bot(?:_[0-9a-f]+)?$/i;

/** Whether the login is a bot (an access token user, a GitHub app `name[bot]`, or `xxx-bot`). */
export function isBot(login: string): boolean {
  return GITLAB_TOKEN_BOT.test(login) || /\[bot\]$/i.test(login) || /[-_.]bot$/i.test(login);
}

/** What to show for a login: the access token bots get a short name instead of their id + hash. */
export function displayLogin(login: string): string {
  const m = GITLAB_TOKEN_BOT.exec(login);
  if (m) return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} bot`;
  return login;
}

export function avatarFor(login: string): { bg: string; fg: string; ini: string } {
  let hash = 0;
  for (let i = 0; i < login.length; i++) hash = (hash * 31 + login.charCodeAt(i)) >>> 0;
  const n = hash % AVATAR_COLOR_COUNT;
  const c = { bg: `var(--av-${n}-bg)`, fg: `var(--av-${n}-fg)` };
  const parts = login.split(/[\s._-]+/).filter(Boolean);
  const ini =
    parts.length > 1
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : login.slice(0, 2).toUpperCase();
  return { ...c, ini };
}

/** Label dots: GitHub/GitLab give a colour per label; reuse it. */
export function labelDot(hex: string): string {
  return `#${hex.replace(/^#/, "")}`;
}

export function formatDuration(secs: number | null): string {
  if (secs == null) return "—";
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return s ? `${m}m ${String(s).padStart(2, "0")}s` : `${m}m`;
}
