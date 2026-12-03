import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, Plus, Trash2, Eye, EyeOff, GripVertical, Bell, CheckCircle, RefreshCw, Palette, Highlighter, KeyRound, FolderGit2, SlidersHorizontal, Info, Columns3, Smartphone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Config, Provider, RepositoryConfig } from "../types";
import { generateId, GITHUB_COM_URL, providerLabel } from "../types";
import { THEMES } from "../lib/themes";
import { COMPACT_BELOW_WIDTH } from "../lib/layout";
import type { LayoutMode } from "../lib/layout";
import { reorderById } from "../lib/reorder";
import { useReorder } from "../hooks/useReorder";
import { ProviderIcon } from "./ProviderIcon";
import { ReorderGhost } from "./ReorderGhost";
import type { Updater } from "../hooks/useUpdater";
import { HighlightRules } from "./HighlightRules";

const DEFAULT_GITLAB_NAMESPACE = "sinequa/rnd";

/** The repo provider button cycles GitHub (Enterprise) → GitHub.com → GitLab. */
const NEXT_PROVIDER: Record<Provider, Provider> = {
  github: "githubcom",
  githubcom: "gitlab",
  gitlab: "github",
};

interface Props {
  config: Config;
  themeId: string;
  /** Applied immediately (a preview), no need to press Save. */
  onThemeChange: (id: string) => void;
  /** The layout in use now: the forced one, or the one the window's width picked. */
  layout: LayoutMode;
  /** Applied immediately too. Picking a layout forces it. */
  onLayoutChange: (mode: LayoutMode) => void;
  layoutForced: boolean;
  onLayoutForcedChange: (forced: boolean) => void;
  onSave: (config: Config) => Promise<void>;
  onClose: () => void;
  onTestNotification: () => void;
  updater: Updater;
}

function AppearanceSection({
  themeId,
  onThemeChange,
  layout,
  onLayoutChange,
  layoutForced,
  onLayoutForcedChange,
}: {
  themeId: string;
  onThemeChange: (id: string) => void;
  layout: LayoutMode;
  onLayoutChange: (mode: LayoutMode) => void;
  layoutForced: boolean;
  onLayoutForcedChange: (forced: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
    <div className="flex flex-col gap-3">
      <div>
        <h3 className={headingCls}>Theme</h3>
        <p className={hintCls}>The look of the whole app. It applies right away, no need to save.</p>
      </div>
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2">
        {THEMES.map((t) => {
          const active = t.id === themeId;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onThemeChange(t.id)}
              className="flex items-center gap-3 px-3 py-2.5 rounded border text-left transition-colors"
              style={{
                background: "var(--c-bg)",
                borderColor: active ? "var(--verm)" : "var(--c-border)",
                boxShadow: active ? "0 0 0 1px var(--verm)" : "none",
              }}
            >
              <span
                aria-hidden="true"
                className="flex shrink-0 overflow-hidden rounded"
                style={{ width: 44, height: 30, border: "1px solid var(--c-border)", background: t.preview.bg }}
              >
                <span style={{ width: 14, background: t.preview.side }} />
                <span className="flex flex-1 flex-col justify-center gap-1 px-1.5">
                  <span style={{ height: 3, borderRadius: 2, background: t.preview.txt, opacity: 0.8 }} />
                  <span style={{ height: 3, width: "60%", borderRadius: 2, background: t.preview.accent }} />
                </span>
              </span>
              <span className="text-sm font-medium text-[var(--c-text)]">{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>

    <div className="flex flex-col gap-3">
      <div>
        <h3 className={headingCls}>Layout</h3>
        <p className={hintCls}>
          Board shows the dashboard of columns, with the open pull request next to the list. Compact is the phone
          layout: one column at a time, and the pull request opens in a sheet sliding up from the bottom. It applies
          right away, and the button next to Refresh on the dashboard switches it too.
        </p>
      </div>
      <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2">
        {LAYOUTS.map((l) => {
          const active = l.id === layout;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onLayoutChange(l.id)}
              className="flex items-center gap-3 px-3 py-2.5 rounded border text-left transition-colors"
              style={{
                background: "var(--c-bg)",
                borderColor: active ? "var(--verm)" : "var(--c-border)",
                boxShadow: active ? "0 0 0 1px var(--verm)" : "none",
              }}
            >
              <span aria-hidden="true" className="shrink-0" style={{ color: active ? "var(--verm)" : "var(--c-text-muted)" }}>
                <l.icon size={22} />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium text-[var(--c-text)]">{l.label}</span>
                <span className="text-xs text-[var(--c-text-muted)]">{l.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      <label className="flex items-center justify-between gap-4 cursor-pointer">
        <span className="flex flex-col">
          <span className="text-sm font-medium text-[var(--c-text)]">Force this layout</span>
          <span className="text-xs text-[var(--c-text-muted)]">
            {layoutForced
              ? "The layout stays as picked, whatever the window's size."
              : `Off: the window's width decides. Compact below ${COMPACT_BELOW_WIDTH} px, the board above.`}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={layoutForced}
          onClick={() => onLayoutForcedChange(!layoutForced)}
          className="relative shrink-0 rounded-full transition-colors"
          style={{
            width: 38,
            height: 22,
            background: layoutForced ? "var(--verm)" : "var(--c-border)",
          }}
        >
          <span
            aria-hidden="true"
            className="absolute rounded-full bg-white transition-transform"
            style={{ top: 3, left: 3, width: 16, height: 16, transform: layoutForced ? "translateX(16px)" : "none" }}
          />
        </button>
      </label>
    </div>
    </div>
  );
}

const LAYOUTS: { id: LayoutMode; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "board", label: "Board", hint: "Columns and split view", icon: Columns3 },
  { id: "compact", label: "Compact", hint: "One column, bottom sheet", icon: Smartphone },
];

function RepoInput({
  repo,
  rank,
  drag,
  onUpdate,
  onRemove,
}: {
  repo: RepositoryConfig;
  /** 1-based position: the order of importance, first is shown top left on the dashboard. */
  rank: number;
  drag: { dragging: boolean; over: boolean; handleProps: ReturnType<ReturnType<typeof useReorder>["handleProps"]> };
  onUpdate: (r: RepositoryConfig) => void;
  onRemove: () => void;
}) {
  const inputCls = "px-2 py-1.5 bg-[var(--c-bg)] border border-[var(--c-border)] rounded text-sm text-[var(--c-text)] placeholder-[var(--c-text-subtle)] focus:outline-none focus:border-[var(--c-accent)]";
  const isGitlab = repo.provider === "gitlab";

  function toggleProvider() {
    const provider = NEXT_PROVIDER[repo.provider];
    // Pre-fill the namespace when switching to GitLab, but never overwrite
    // something the user already typed.
    const owner =
      provider === "gitlab" && repo.owner.trim() === ""
        ? DEFAULT_GITLAB_NAMESPACE
        : repo.owner;
    onUpdate({ ...repo, provider, owner });
  }

  return (
    <div
      data-reorder-id={repo.id}
      className="flex items-center gap-2 rounded"
      style={{
        opacity: drag.dragging ? 0.4 : 1,
        boxShadow: drag.over ? "0 0 0 2px var(--verm)" : "0 0 0 2px transparent",
        transition: "opacity .15s ease, box-shadow .15s ease",
      }}
    >
      <button
        type="button"
        {...drag.handleProps}
        aria-label="Drag to reorder"
        title="Drag to reorder"
        className="shrink-0 -mr-1 p-0.5 rounded text-[var(--c-text-muted)] hover:text-[var(--c-text)] cursor-grab"
        style={{ touchAction: "none" }}
      >
        <GripVertical size={14} />
      </button>
      <span className="shrink-0 w-4 text-right text-xs font-mono text-[var(--c-text-subtle)]">{rank}</span>
      <button
        type="button"
        onClick={toggleProvider}
        title={`Switch to ${providerLabel(NEXT_PROVIDER[repo.provider])}`}
        className="flex items-center gap-1.5 shrink-0 w-[104px] px-2 py-1.5 bg-[var(--c-bg)] border border-[var(--c-border)] rounded text-xs font-medium text-[var(--c-text)] hover:bg-[var(--c-bg-hover)] transition-colors"
      >
        <ProviderIcon provider={repo.provider} size={13} />
        {providerLabel(repo.provider)}
      </button>
      <input
        type="text"
        placeholder={isGitlab ? "namespace" : "owner"}
        value={repo.owner}
        onChange={(e) => onUpdate({ ...repo, owner: e.target.value })}
        className={`w-28 shrink-0 ${inputCls}`}
      />
      <span className="text-[var(--c-text-muted)]">/</span>
      <input
        type="text"
        placeholder="repo"
        value={repo.name}
        onChange={(e) => onUpdate({ ...repo, name: e.target.value })}
        className={`flex-1 min-w-0 ${inputCls}`}
      />
      <input
        type="text"
        placeholder="Label (optional)"
        value={repo.label ?? ""}
        onChange={(e) => onUpdate({ ...repo, label: e.target.value || undefined })}
        className={`w-28 shrink-0 ${inputCls}`}
      />
      <button
        onClick={onRemove}
        aria-label="Remove repository"
        className="shrink-0 text-[var(--c-text-muted)] hover:text-[var(--c-red)] transition-colors"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

const inputCls = "w-full px-3 py-2 bg-[var(--c-bg)] border border-[var(--c-border)] rounded text-sm text-[var(--c-text)] placeholder-[var(--c-text-subtle)] focus:outline-none focus:border-[var(--c-accent)]";
const labelCls = "text-sm font-medium text-[var(--c-text)]";

function SourceSection({
  provider,
  url,
  token,
  onUrlChange,
  onTokenChange,
}: {
  provider: Provider;
  url: string;
  token: string;
  /** Absent for github.com, whose URL is fixed. */
  onUrlChange?: (v: string) => void;
  onTokenChange: (v: string) => void;
}) {
  const [showToken, setShowToken] = useState(false);
  const isGitlab = provider === "gitlab";
  const name = providerLabel(provider);
  // Where the host lets you create a token; nothing to link to until the instance's URL is filled in.
  const tokenUrl = url ? `${url}${isGitlab ? "/-/user_settings/personal_access_tokens" : "/settings/tokens"}` : null;

  return (
    <div className="flex flex-col gap-3 p-3 border border-[var(--c-border)] rounded-lg">
      <div className="flex items-center gap-2">
        <ProviderIcon provider={provider} size={14} />
        <span className={labelCls}>{name}</span>
      </div>

      {onUrlChange && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-[var(--c-text-muted)]">
            {isGitlab
              ? "URL of your GitLab instance."
              : "URL of your GitHub Enterprise instance."}
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => onUrlChange(e.target.value.replace(/\/$/, ""))}
            placeholder={isGitlab ? "https://gitlab.chapsvision.in" : "https://github.sinequa.com"}
            className={`${inputCls} font-mono`}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {/* Not a <label>: it would hand a click on its text to the link inside it. */}
        <p className="text-xs text-[var(--c-text-muted)]">
          Personal Access Token with{" "}
          <code className="bg-[var(--c-bg-inset)] px-1 rounded">
            {isGitlab ? "api" : "repo"}
          </code>{" "}
          scope{isGitlab ? " (read_api only lets Komitt look, not approve, merge or retry)" : ""}. Create one at{" "}
          {tokenUrl ? (
            <button
              type="button"
              onClick={() => openExternal(tokenUrl)}
              title="Open in your browser"
              className="inline cursor-pointer break-all bg-transparent p-0 text-left font-mono text-[11px] text-[var(--c-text)] underline hover:opacity-80"
            >
              {tokenUrl}
            </button>
          ) : (
            <span className="font-mono text-[11px]">your instance's token page</span>
          )}
          .
        </p>
        <div className="relative">
          <input
            type={showToken ? "text" : "password"}
            value={token}
            onChange={(e) => onTokenChange(e.target.value)}
            placeholder={isGitlab ? "glpat-..." : "ghp_..."}
            className={`${inputCls} pr-10 font-mono`}
          />
          <button
            onClick={() => setShowToken((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--c-text-muted)] hover:text-[var(--c-text)] transition-colors"
          >
            {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}

const headingCls = "text-xs font-medium uppercase tracking-wide text-[var(--c-text-muted)]";
const hintCls = "mt-1 text-sm text-[var(--c-text-muted)]";

type Category = "appearance" | "highlights" | "sources" | "repositories" | "general" | "about";

const CATEGORIES: { id: Category; label: string; icon: LucideIcon }[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "highlights", label: "Highlights", icon: Highlighter },
  { id: "sources", label: "Sources", icon: KeyRound },
  { id: "repositories", label: "Repositories", icon: FolderGit2 },
  { id: "about", label: "About", icon: Info },
];

const REPO_URL = "https://github.com/hebus/komitt";
const LINKS = [
  { label: "Source code", url: REPO_URL },
  { label: "Releases", url: `${REPO_URL}/releases` },
  { label: "Report a problem", url: `${REPO_URL}/issues/new` },
];

function openExternal(url: string) {
  if (!("__TAURI_INTERNALS__" in window)) {
    window.open(url, "_blank", "noopener");
    return;
  }
  invoke("open_url", { url }).catch(() => {});
}

/** "Check for updates" and what came out of it, with the install step when there is one. */
function UpdateCheck({ updater }: { updater: Updater }) {
  const { status, version, progress, error, checking, checkResult, checkManually, install } = updater;
  const installing = status === "installing";
  const btn =
    "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--c-border)] bg-[var(--c-bg-inset)] hover:bg-[var(--c-bg-hover)] text-[var(--c-text)] transition-colors disabled:opacity-50";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button type="button" onClick={checkManually} disabled={checking || installing} className={btn}>
        <RefreshCw size={12} className={checking ? "animate-spin" : ""} />
        Check for updates
      </button>
      {installing ? (
        <span className="text-sm text-[var(--c-text-muted)]">
          Downloading version {version}{progress !== null ? ` — ${progress}%` : "…"}
        </span>
      ) : status === "available" || status === "error" ? (
        <>
          <span className={`text-sm ${status === "error" ? "text-[var(--c-red)]" : "text-[var(--c-text)]"}`}>
            {status === "error" ? `Update to ${version} failed: ${error}` : `Version ${version} is available.`}
          </span>
          <button
            type="button"
            onClick={install}
            className="px-3 py-1.5 bg-[var(--verm)] hover:opacity-90 text-[var(--on-verm)] text-xs font-semibold rounded transition-opacity"
          >
            {status === "error" ? "Retry" : "Install and restart"}
          </button>
        </>
      ) : checkResult === "upToDate" ? (
        <span className="flex items-center gap-1.5 text-sm text-[var(--c-text-muted)]">
          <CheckCircle size={13} className="text-[var(--c-green)]" /> You have the latest version.
        </span>
      ) : checkResult === "failed" ? (
        <span className="text-sm text-[var(--c-red)]">Couldn't check for updates. Try again later.</span>
      ) : null}
    </div>
  );
}

function AboutSection({ version, updater }: { version: string | null; updater: Updater }) {
  return (
    <div>
      <h3 className={headingCls}>About</h3>
      <p className="mt-1 text-sm text-[var(--c-text)]">Komitt {version ? `v${version}` : ""}</p>
      <p className="text-sm text-[var(--c-text-muted)]">
        Keeps an eye on your GitHub pull requests and GitLab merge requests. Free and open source.
      </p>

      <h3 className={`mt-8 ${headingCls}`}>Updates</h3>
      <UpdateCheck updater={updater} />

      <h3 className={`mt-8 ${headingCls}`}>Links</h3>
      <ul className="mt-2 space-y-1">
        {LINKS.map(({ label, url }) => (
          <li key={url}>
            <button
              type="button"
              onClick={() => openExternal(url)}
              className="text-sm underline text-[var(--c-text-muted)] hover:text-[var(--c-text)]"
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Settings({ config, themeId, onThemeChange, layout, onLayoutChange, layoutForced, onLayoutForcedChange, onSave, onClose, onTestNotification, updater }: Props) {
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>(CATEGORIES[0].id);
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Lazy import: there is no Tauri runtime in a plain browser (`npm run dev`).
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    import("@tauri-apps/api/app")
      .then((app) => app.getVersion())
      .then(setAppVersion)
      .catch(() => {});
  }, []);
  const [local, setLocal]         = useState<Config>(config);
  const [saving, setSaving]       = useState(false);
  const [notifSent, setNotifSent] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(local);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function addRepo() {
    setLocal((c) => ({
      ...c,
      repositories: [
        ...c.repositories,
        { id: generateId(), provider: "github", owner: "", name: "" },
      ],
    }));
  }

  function updateRepo(id: string, updated: RepositoryConfig) {
    setLocal((c) => ({
      ...c,
      repositories: c.repositories.map((r) => (r.id === id ? updated : r)),
    }));
  }

  const reorder = useReorder((fromId, toId) =>
    setLocal((c) => ({ ...c, repositories: reorderById(c.repositories, fromId, toId) })),
  );

  function removeRepo(id: string) {
    setLocal((c) => ({
      ...c,
      repositories: c.repositories.filter((r) => r.id !== id),
    }));
  }

  function sendTestNotification() {
    onTestNotification();
    setNotifSent(true);
    setTimeout(() => setNotifSent(false), 3000);
  }

  // Escape closes, except while a row is being dragged: there it only cancels the drag.
  const dragging = reorder.dragId !== null;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && !dragging && onClose();
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, dragging]);

  // Up/Down move between categories, like any vertical list of tabs.
  function onTabKeyDown(e: ReactKeyboardEvent, at: number) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = CATEGORIES[(at + step + CATEGORIES.length) % CATEGORIES.length];
    setCategory(next.id);
    tabs.current[next.id]?.focus();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[8vh] backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="flex h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--c-border)] bg-[var(--c-bg-subtle)] text-[var(--c-text)] shadow-2xl"
      >
        <div className="flex items-center border-b border-[var(--c-border)] px-4 py-3">
          <h2 id="settings-title" className="text-sm font-semibold">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="ml-auto rounded p-1 text-[var(--c-text-muted)] hover:text-[var(--c-text)] hover:bg-[var(--c-bg-hover)] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Settings categories"
            className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-[var(--c-border)] bg-[var(--c-bg)] p-2"
          >
            {CATEGORIES.map(({ id, label, icon: CategoryIcon }, at) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  ref={(el) => { tabs.current[id] = el; }}
                  type="button"
                  role="tab"
                  id={`settings-tab-${id}`}
                  aria-selected={active}
                  aria-controls="settings-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => setCategory(id)}
                  onKeyDown={(e) => onTabKeyDown(e, at)}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--c-accent)]"
                  style={{
                    background: active ? "var(--sel)" : "transparent",
                    color: active ? "var(--c-text)" : "var(--c-text-muted)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  <CategoryIcon size={15} className="shrink-0" />
                  {label}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id="settings-panel"
            aria-labelledby={`settings-tab-${category}`}
            className="min-w-0 flex-1 overflow-y-auto px-6 py-5"
          >
            {category === "appearance" && (
              <AppearanceSection
                themeId={themeId}
                onThemeChange={onThemeChange}
                layout={layout}
                onLayoutChange={onLayoutChange}
                layoutForced={layoutForced}
                onLayoutForcedChange={onLayoutForcedChange}
              />
            )}

            {category === "highlights" && (
              <HighlightRules
                themeId={themeId}
                highlights={local.highlights}
                onChange={(next) => setLocal((c) => ({ ...c, highlights: next }))}
              />
            )}

            {category === "sources" && (
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className={headingCls}>Sources</h3>
                  <p className={hintCls}>
                    One token per source. Only the ones you use need a token; a missing one only affects its own repositories.
                  </p>
                </div>
                <SourceSection
                  provider="github"
                  url={local.githubUrl}
                  token={local.githubToken}
                  onUrlChange={(v) => setLocal((c) => ({ ...c, githubUrl: v }))}
                  onTokenChange={(v) => setLocal((c) => ({ ...c, githubToken: v }))}
                />
                <SourceSection
                  provider="githubcom"
                  url={GITHUB_COM_URL}
                  token={local.githubComToken}
                  onTokenChange={(v) => setLocal((c) => ({ ...c, githubComToken: v }))}
                />
                <SourceSection
                  provider="gitlab"
                  url={local.gitlabUrl}
                  token={local.gitlabToken}
                  onUrlChange={(v) => setLocal((c) => ({ ...c, gitlabUrl: v }))}
                  onTokenChange={(v) => setLocal((c) => ({ ...c, gitlabToken: v }))}
                />
              </div>
            )}

            {category === "repositories" && (
              <div>
                <div className="flex items-center justify-between">
                  <h3 className={headingCls}>Repositories</h3>
                  <button
                    type="button"
                    onClick={addRepo}
                    className="flex items-center gap-1 px-2 py-1 text-xs text-[var(--c-accent)] hover:bg-[var(--c-bg-inset)] rounded transition-colors"
                  >
                    <Plus size={12} />
                    Add repo
                  </button>
                </div>
                {local.repositories.length === 0 ? (
                  <p className="text-xs text-[var(--c-text-subtle)] py-6 text-center">
                    No repositories configured. Click "Add repo" to start.
                  </p>
                ) : (
                  <>
                    <p className={hintCls}>
                      {local.repositories.length > 1
                        ? "Order of importance: the first repository comes first on the dashboard. Drag a row, or a card on the dashboard, to reorder."
                        : "Pick the source with the first button, then type the owner and the repository."}
                    </p>
                    <div className="mt-3 flex flex-col gap-2">
                      {local.repositories.map((repo, i) => (
                        <RepoInput
                          key={repo.id}
                          repo={repo}
                          rank={i + 1}
                          drag={{
                            dragging: reorder.dragId === repo.id,
                            over: reorder.overId === repo.id,
                            handleProps: reorder.handleProps(repo.id, repo.label || `${repo.owner}/${repo.name}`),
                          }}
                          onUpdate={(r) => updateRepo(repo.id, r)}
                          onRemove={() => removeRepo(repo.id)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {category === "general" && (
              <div>
                <h3 className={headingCls}>Refresh interval</h3>
                <p className={hintCls}>How often Komitt polls your sources for changes.</p>
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={local.refreshInterval}
                    onChange={(e) =>
                      setLocal((c) => ({ ...c, refreshInterval: Math.max(10, Number(e.target.value)) }))
                    }
                    className="w-24 px-3 py-2 bg-[var(--c-bg)] border border-[var(--c-border)] rounded text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent)]"
                  />
                  <span className="text-sm text-[var(--c-text-muted)]">seconds</span>
                </div>

                <h3 className={`mt-8 ${headingCls}`}>Notifications</h3>
                <p className={hintCls}>Notifications for new and merged PRs.</p>
                <button
                  type="button"
                  onClick={sendTestNotification}
                  className="mt-3 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[var(--c-border)] bg-[var(--c-bg-inset)] hover:bg-[var(--c-bg-hover)] text-[var(--c-text)] transition-colors"
                >
                  {notifSent
                    ? <><CheckCircle size={12} className="text-[var(--c-green)]" /> Sent</>
                    : <><Bell size={12} /> Send a test notification</>
                  }
                </button>
              </div>
            )}

            {category === "about" && <AboutSection version={appVersion} updater={updater} />}
          </div>
        </div>

        <ReorderGhost drag={reorder.ghost} />

        <div className="flex items-center justify-end gap-2 border-t border-[var(--c-border)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[var(--c-text-muted)] hover:text-[var(--c-text)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 bg-[var(--verm)] hover:opacity-90 disabled:opacity-50 text-[var(--on-verm)] text-sm font-semibold rounded transition-opacity"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
