import type { Config, PrDetail, PullRequest, StageStatus } from "../types";

/** Fictional data (same set as the design handoff). Nothing here is real. */
export const DEMO_CONFIG: Config = {
  githubToken: "",
  githubUrl: "https://github.example.com",
  githubComToken: "",
  gitlabToken: "demo",
  gitlabUrl: "https://git.example.com",
  refreshInterval: 60,
  columns: [],
  highlights: [
    { id: "h1", pattern: "^chore", target: "title", regex: true, color: "rgba(234, 179, 8, 0.16)", intensity: 100, textAuto: true, textTone: 100 },
    { id: "h2", pattern: "billing", target: "both", regex: false, color: "rgba(59, 130, 246, 0.18)", intensity: 100, textAuto: true, textTone: 100 },
  ],
  repositories: [
    { id: "aurora", provider: "gitlab", owner: "acme", name: "aurora", label: "Aurora" },
    { id: "nimbus", provider: "gitlab", owner: "acme", name: "nimbus", label: "Nimbus" },
    { id: "harbor", provider: "gitlab", owner: "acme", name: "harbor", label: "Harbor" },
    { id: "beacon", provider: "gitlab", owner: "acme", name: "beacon", label: "Beacon" },
    { id: "lumen", provider: "gitlab", owner: "acme", name: "lumen", label: "Lumen" },
  ],
};

const LABEL_COLORS: Record<string, string> = {
  feature: "7db4ff", search: "6fe0d2", fix: "ffa066", auth: "c4a8ff", documentation: "c4a8ff",
  release: "f5c15a", refactor: "6fe0d2", export: "7db4ff", billing: "5ee38d", performance: "5ee38d",
  emails: "e58fb8", webhooks: "7db4ff", cli: "f5c15a", parser: "6fe0d2", tests: "5ee38d", dependencies: "ffa066",
};

type Pipe = "passed" | "failed" | "running";
interface Row {
  n: number; repo: string; base: string; head: string; title: string; author: string;
  hoursAgo: number; approved: boolean; pipe: Pipe; conflicts: boolean; draft: boolean;
  labels: string[]; reviewers: [string, boolean][];
}
const R = (n: number, repo: string, base: string, head: string, title: string, author: string, hoursAgo: number,
  approved: boolean, pipe: Pipe, conflicts: boolean, draft: boolean, labels: string[], reviewers: [string, boolean][]): Row =>
  ({ n, repo, base, head, title, author, hoursAgo, approved, pipe, conflicts, draft, labels, reviewers });

const ROWS: Row[] = [
  R(412, "aurora", "develop", "feat/fuzzy-query", "feat(search): add fuzzy matching to the query bar", "ada", 2, false, "running", false, false, ["feature", "search"], [["marc", false], ["sana", false]]),
  R(409, "aurora", "develop", "changeset-release/develop", "chore: version packages", "release-bot", 24, true, "passed", false, false, ["release"], [["ada", true], ["marc", true]]),
  R(401, "aurora", "release/2.4.0", "fix/token-refresh", "fix(auth): refresh the token before it expires", "marc", 3, false, "failed", false, false, ["fix", "auth"], [["ines", false], ["theo", false]]),
  R(398, "aurora", "release/2.4.0", "docs/contributing", "docs: update the contributing guide", "sana", 5, true, "passed", false, false, ["documentation"], [["ada", true]]),
  R(395, "aurora", "release/2.4.0", "refactor/cache-split", "Draft: refactor(cache): split the cache layer", "theo", 26, false, "running", false, true, ["refactor"], [["marc", false]]),
  R(390, "aurora", "release/2.4.0", "changeset-release/release/2.4.0", "chore: version packages", "release-bot", 72, false, "failed", true, false, ["release"], [["ada", false]]),
  R(377, "aurora", "release/2.3.0", "fix/csv-empty", "fix(export): handle empty CSV columns", "ines", 170, false, "passed", false, false, ["fix", "export"], [["sana", true], ["theo", false]]),
  R(88, "nimbus", "main", "feat/annual-plan", "feat(billing): add the annual plan toggle", "sana", 1, false, "running", false, false, ["feature", "billing"], [["theo", false], ["ines", false]]),
  R(87, "nimbus", "main", "fix/invoice-header", "fix(ui): align the invoice table header", "ada", 4, true, "passed", false, false, ["fix"], [["sana", true], ["marc", true]]),
  R(84, "nimbus", "main", "perf/plan-cache", "perf(api): cache the plan lookups", "marc", 25, false, "failed", false, false, ["performance"], [["ada", false]]),
  R(81, "nimbus", "main", "feat/receipt-template", "Draft: feat(emails): new receipt template", "ines", 49, false, "passed", false, true, ["feature", "emails"], [["sana", false]]),
  R(79, "nimbus", "release/1.9.0", "fix/webhook-retry", "fix(webhooks): retry on 502 responses", "theo", 50, true, "passed", true, false, ["fix", "webhooks"], [["marc", true], ["ines", true]]),
  R(233, "harbor", "main", "feat/dry-run", "feat(cli): add the --dry-run flag", "marc", 0.5, false, "running", false, false, ["feature", "cli"], [["ada", false], ["theo", false]]),
  R(231, "harbor", "main", "fix/trim-whitespace", "fix(parser): trim trailing whitespace", "ada", 6, true, "passed", false, false, ["fix", "parser"], [["marc", true], ["sana", true]]),
  R(228, "harbor", "main", "test/nested-blocks", "test(parser): cover the nested blocks", "theo", 24, false, "passed", false, false, ["tests", "parser"], [["ines", false]]),
  R(57, "beacon", "main", "feat/status-page", "feat(ui): public status page", "sana", 3, false, "running", false, false, ["feature"], [["marc", false]]),
  R(55, "beacon", "main", "fix/alert-dedupe", "fix(alerts): deduplicate repeated alerts", "ines", 8, true, "passed", false, false, ["fix"], [["ada", true], ["theo", true]]),
  R(19, "lumen", "develop", "chore/bump-deps", "chore(deps): bump the build toolchain", "release-bot", 30, true, "passed", false, false, ["dependencies"], [["marc", true]]),
];

const user = (login: string) => ({ login, avatarUrl: "" });
const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

/** Repositories that do not require an approval to merge: a passing pipeline is enough. */
const NO_APPROVAL_NEEDED = new Set(["harbor"]);

function toPr(r: Row): PullRequest {
  const mergeable =
    !r.draft && !r.conflicts && r.pipe === "passed" && (r.approved || NO_APPROVAL_NEEDED.has(r.repo));
  return {
    number: r.n,
    title: r.title,
    url: `https://git.example.com/acme/${r.repo}/-/merge_requests/${r.n}`,
    isDraft: r.draft,
    createdAt: ago(r.hoursAgo + 20),
    updatedAt: ago(r.hoursAgo),
    headRefName: r.head,
    baseRefName: r.base,
    reviewDecision: r.approved ? "APPROVED" : "REVIEW_REQUIRED",
    mergeable,
    hasConflicts: r.conflicts,
    pipelineFailed: r.pipe === "failed",
    pipeline: r.pipe,
    author: user(r.author),
    labels: r.labels.map((name) => ({ name, color: LABEL_COLORS[name] ?? "a0a0a8" })),
    requestedReviewers: r.reviewers.filter(([, ok]) => !ok).map(([l]) => user(l)),
    approvers: r.reviewers.filter(([, ok]) => ok).map(([l]) => user(l)),
  };
}

export function demoPrs(repo: string): PullRequest[] {
  return ROWS.filter((r) => r.repo === repo).map(toPr);
}

const STAGES: [string, number][] = [["Build", 42], ["Lint", 18], ["Unit tests", 72], ["End-to-end", 185]];

export function demoDetail(repo: string, number: number): PrDetail {
  const r = ROWS.find((x) => x.repo === repo && x.n === number) ?? ROWS[0];
  const status = (i: number): StageStatus => {
    if (r.pipe === "passed") return "passed";
    if (r.pipe === "failed") return i < 2 ? "passed" : i === 2 ? "failed" : "skipped";
    return i < 2 ? "passed" : i === 2 ? "running" : "queued";
  };
  return {
    description:
      `## Summary\n\nThis change merges \`${r.head}\` into \`${r.base}\`.\n\n` +
      `- Keeps the public API unchanged\n- Adds tests for the new behaviour\n- Updates the docs\n\n` +
      `## How to test\n\n\`\`\`bash\nnpm test -- --filter ${r.head.split("/").pop()}\n\`\`\`\n\n` +
      `| Case | Before | After |\n|---|---|---|\n| Empty input | error | handled |\n| Large input | slow | 3x faster |\n\n` +
      `## Checklist\n\n- [x] Tests added\n- [x] Docs updated\n- [ ] Release notes\n`,
    pipelineStages: STAGES.map(([name, secs], i) => ({
      name,
      status: status(i),
      durationSecs: status(i) === "passed" || status(i) === "failed" ? secs : null,
      // The last one stands for a check no host can replay on its own (an external status).
      jobId: i === STAGES.length - 1 ? null : r.n * 10 + i,
    })),
    reviewers: r.reviewers.map(([login, ok]) => ({ login, avatarUrl: "", state: ok ? "approved" : "requested" })),
    activity: [
      { text: `${r.author} opened this merge request`, time: ago(r.hoursAgo + 20) },
      { text: `${r.reviewers[0][0]} was requested for review`, time: ago(r.hoursAgo + 12) },
      { text: `Pipeline ${r.pipe}`, time: ago(r.hoursAgo + 1) },
    ],
  };
}
