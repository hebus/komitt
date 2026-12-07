import { useState, useEffect, useRef, useCallback } from "react";
import { GitPullRequest, Settings as SettingsIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useConfig } from "./hooks/useConfig";
import { usePRData } from "./hooks/usePRData";
import { usePRDetail, usePRAction, useRetryJob } from "./hooks/usePRDetail";
import { useViewer, useViewerLogins, hostOf } from "./hooks/useViewer";
import { useToast } from "./hooks/useToast";
import { useNotifications } from "./hooks/useNotifications";
import { useUpdater } from "./hooks/useUpdater";
import { HighlightProvider } from "./hooks/useHighlights";
import { TitleBar } from "./components/TitleBar";
import { Sidebar } from "./components/Sidebar";
import type { RepoState } from "./components/Sidebar";
import { DetailView } from "./components/DetailView";
import { Settings } from "./components/Settings";
import { UpdateBanner } from "./components/UpdateBanner";
import { ToastContainer } from "./components/ToastContainer";
import type { FilterStatus, PipelineStage, PrAction, PREvent } from "./types";
import { providerCreds, providerLabel, repoHomeUrl } from "./types";
import { actionToast, itemKey, makeItem, prKey } from "./lib/pr";
import { columnOf, withRoot } from "./lib/reorder";
import type { Item } from "./lib/pr";
import { applyTheme, loadThemeId } from "./lib/themes";
import { hideSplash } from "./lib/splash";
import { withTransition } from "./lib/viewTransition";
import {
  loadLayoutForced,
  loadLayoutMode,
  saveLayoutForced,
  saveLayoutMode,
  useCompactWindow,
  useNarrowWindow,
} from "./lib/layout";
import type { LayoutMode } from "./lib/layout";
import { Sheet } from "./components/Sheet";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

interface ActionToastState {
  id: number;
  text: string;
  error: boolean;
}

export default function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [themeId, setThemeId] = useState(loadThemeId);
  // The layout the user picked, and whether it is forced. Otherwise the window's width decides.
  const [layoutPick, setLayoutPick] = useState<LayoutMode>(loadLayoutMode);
  const [layoutForced, setLayoutForced] = useState(loadLayoutForced);
  const compactWindow = useCompactWindow();
  const layout: LayoutMode = layoutForced ? layoutPick : compactWindow ? "compact" : "board";
  const compact = layout === "compact";
  // Picking a layout (the dashboard toggle, the settings) is an explicit choice: it is kept from then on,
  // until "Force this layout" is switched off again.
  function chooseLayout(mode: LayoutMode) {
    setLayoutPick(mode);
    saveLayoutMode(mode);
    if (!layoutForced) changeForced(true);
  }
  function changeForced(forced: boolean) {
    setLayoutForced(forced);
    saveLayoutForced(forced);
  }
  // The open PR goes into a bottom sheet in compact layout, and in the board layout when the window is too narrow for the split view.
  const narrow = useNarrowWindow();
  const sheetMode = compact || narrow;
  // Compact: the column shown in the list (the switcher picks it).
  const [compactColumnId, setCompactColumnId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [spinTurns, setSpinTurns] = useState(0);
  const [flash, setFlash] = useState<ActionToastState | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { config, loading, saveConfig, moveRepository, addColumn, renameColumn, removeColumn } = useConfig();
  // The splash in index.html keeps the loader on screen until the config is in.
  useEffect(() => {
    if (!loading) hideSplash();
  }, [loading]);
  const queryClient = useQueryClient();
  const { toasts, addToast, dismissToast } = useToast();
  const { addNotification } = useNotifications();
  const updater = useUpdater();
  const pendingRef = useRef<PREvent[]>([]);

  const showFlash = useCallback((text: string, error = false) => {
    clearTimeout(flashTimer.current);
    setFlash({ id: Date.now(), text, error });
    flashTimer.current = setTimeout(() => setFlash(null), error ? 8000 : 6000);
  }, []);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const handlePREvent = useCallback(async (event: PREvent) => {
    addNotification(event);
    const visible = isTauri() ? await getCurrentWindow().isVisible() : true;
    if (visible) {
      addToast(event);
    } else {
      pendingRef.current.push(event);
    }
  }, [addToast, addNotification]);

  useEffect(() => {
    if (!isTauri()) return;
    let cleanup: (() => void) | undefined;
    getCurrentWindow()
      .listen("tauri://focus", () => {
        const pending = pendingRef.current;
        if (pending.length > 0) {
          pending.forEach(addToast);
          pendingRef.current = [];
        }
      })
      .then((unlisten) => { cleanup = unlisten; });
    return () => { cleanup?.(); };
  }, [addToast]);

  const queries = usePRData(config, handlePREvent);

  useEffect(() => {
    applyTheme(themeId);
  }, [themeId]);

  const hasRepos = config.repositories.length > 0;
  // Enough to work with as soon as one configured repo has a token for its own
  // source — a missing token on the other source only affects its own group.
  const hasToken = config.repositories.some(
    (repo) => providerCreds(config, repo).token.length > 0,
  );
  const missingProviders = Array.from(
    new Set(
      config.repositories
        .filter((repo) => providerCreds(config, repo).token.length === 0)
        .map((repo) => providerLabel(repo.provider)),
    ),
  );

  // ── Data ──
  const columns = withRoot(config.columns);
  const viewerLogins = useViewerLogins(config);
  const repoStates: RepoState[] = config.repositories.map((repo, i) => {
    const q = queries[i];
    const items = (q?.data?.prs ?? []).map((pr) => makeItem(config, repo, pr, viewerLogins[repo.provider] ?? null));
    return {
      repo,
      label: repo.label ?? `${repo.owner}/${repo.name}`,
      items,
      error: q?.data?.error ?? (q?.error ? String(q.error) : null),
      lastUpdated: q?.data?.lastUpdated ?? null,
      loading: q?.isFetching ?? false,
      columnId: columnOf(repo, columns),
      webUrl: repoHomeUrl(providerCreds(config, repo).baseUrl, repo),
    };
  });
  const allItems: Item[] = repoStates.flatMap((r) => r.items);
  const itemsKey = allItems.map((i) => i.key).join("|");
  const selected = allItems.find((i) => i.key === selectedKey) ?? null;
  // Split view: only the column holding the open PR stays in the sidebar.
  const activeColumnId = compact
    ? columns.find((c) => c.id === compactColumnId)?.id ?? columns[0].id
    : selected && !narrow
      ? columnOf(selected.repo, columns)
      : null;
  const related = selected
    ? allItems.filter(
        (i) =>
          i.repo.id === selected.repo.id &&
          i.pr.baseRefName === selected.pr.baseRefName &&
          i.key !== selected.key,
      )
    : [];

  const firstLoad = hasToken && queries.some((q) => q.isLoading) && allItems.length === 0;
  const everyQuerySettled = queries.every((q) => !q.isLoading);
  // The open PR vanished (merged, closed): move to the next one of its branch, or back to the list.
  const lastSelected = useRef<Item | null>(null);
  useEffect(() => {
    if (selected) {
      lastSelected.current = selected;
      return;
    }
    if (!selectedKey || !everyQuerySettled) return;
    const prev = lastSelected.current;
    const next = prev
      ? allItems.find((i) => i.repo.id === prev.repo.id && i.pr.baseRefName === prev.pr.baseRefName)
      : undefined;
    setSelectedKey(next ? next.key : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, selectedKey, everyQuerySettled]);

  const detail = usePRDetail(selected);
  const action = usePRAction();
  const retryJob = useRetryJob();
  const { viewer, source } = useViewer(config);

  // Dashboard <-> split view is animated; moving between two open items is not a layout change.
  function selectItem(key: string) {
    if (sheetMode || selectedKey) setSelectedKey(key);
    else withTransition(() => setSelectedKey(key));
  }
  // Switching tab animates: the highlight glides, the repository cards resize and cross-fade.
  function changeTab(next: FilterStatus) {
    if (next === filter) return;
    withTransition(() => setFilter(next), "tab");
  }
  function backToList() {
    if (sheetMode) setSelectedKey(null);
    else withTransition(() => setSelectedKey(null));
  }

  function refreshAll() {
    setSpinTurns((n) => n + 1);
    queryClient.invalidateQueries({ queryKey: ["prs"] });
    queryClient.invalidateQueries({ queryKey: ["pr-detail"] });
    showFlash("Refreshing…");
  }

  function runAction(item: Item, kind: PrAction) {
    action.mutate(
      { item, action: kind },
      {
        onSuccess: () => {
          showFlash(actionToast(kind, item));
          if (kind === "merge") {
            // Land on the next item of the same branch instead of an empty pane.
            const next = allItems.find(
              (i) =>
                i.key !== item.key &&
                i.repo.id === item.repo.id &&
                i.pr.baseRefName === item.pr.baseRefName,
            );
            setSelectedKey(next ? next.key : null);
          }
        },
        onError: (err) => showFlash(typeof err === "string" ? err : String(err), true),
      },
    );
  }

  function replayJob(item: Item, stage: PipelineStage) {
    retryJob.mutate(
      { item, stage },
      {
        onSuccess: () => showFlash(`Replaying ${stage.name} on ${prKey(item)}`),
        onError: (err) => showFlash(typeof err === "string" ? err : String(err), true),
      },
    );
  }

  async function copyLink(item: Item) {
    try {
      await navigator.clipboard.writeText(item.pr.url);
      showFlash("Link copied");
    } catch {
      showFlash("Could not access the clipboard", true);
    }
  }

  // A notification was clicked: open that PR/MR here. One that is no longer open (a merged one) is not in
  // the list any more, so it goes to the provider's website instead.
  function openFromNotification(event: PREvent) {
    const repo = config.repositories.find(
      (r) => r.provider === event.provider && `${r.owner}/${r.name}` === event.repo,
    );
    const key = repo ? itemKey(repo, event.prNumber) : null;
    if (repo && key && allItems.some((i) => i.key === key)) {
      setShowSettings(false);
      setCompactColumnId(columnOf(repo, columns));
      selectItem(key);
    } else if (event.url) {
      void invoke("open_url", { url: event.url }).catch(() => {});
    }
  }

  function openItem(item: Item) {
    void invoke("open_url", { url: item.pr.url });
  }

  if (loading) {
    // The loader itself is the splash in index.html; only the frame is drawn here.
    return (
      <div className="kb-root flex flex-col h-screen" style={{ background: "var(--bg)" }}>
        <TitleBar />
      {!updater.dismissed && (
        <UpdateBanner
          status={updater.status}
          version={updater.version}
          progress={updater.progress}
          error={updater.error}
          onInstall={updater.install}
          onDismiss={updater.dismiss}
        />
      )}
      </div>
    );
  }

  const setupNeeded = !hasToken || !hasRepos;
  // Two modes, "is an item open": the wide list by default, the split view once one is.
  const wide = !compact && (narrow || !selected);

  const setupNotice = setupNeeded ? (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
        textAlign: "center",
        padding: "72px 32px",
      }}
    >
      <GitPullRequest size={40} style={{ color: "var(--ring)" }} />
      <div>
        <p style={{ fontWeight: 600, margin: "0 0 4px", fontSize: 15 }}>
          {!hasRepos ? "Add repositories to monitor" : `Configure your ${missingProviders.join(" / ")} token`}
        </p>
        <p style={{ margin: 0, fontSize: 14, color: "var(--sub)" }}>
          {!hasRepos
            ? "Open Settings to add GitHub or GitLab repositories."
            : "Open Settings to add the Personal Access Token for that source."}
        </p>
      </div>
      <button
        onClick={() => setShowSettings(true)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          height: 40,
          padding: "0 18px",
          border: 0,
          borderRadius: 8,
          background: "var(--verm)",
          color: "var(--on-verm)",
          fontFamily: "inherit",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <SettingsIcon size={14} />
        Open Settings
      </button>
    </div>
  ) : null;

  return (
    <HighlightProvider highlights={config.highlights} themeId={themeId}>
    <div
      className="kb-root"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        background: "var(--bg)",
        color: "var(--txt)",
      }}
    >
      <TitleBar />
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <Sidebar
          repos={repoStates}
          allItems={allItems}
          search={search}
          onSearchChange={setSearch}
          tab={filter}
          onTabChange={changeTab}
          selectedKey={selectedKey}
          onSelect={selectItem}
          onRefresh={refreshAll}
          refreshing={queries.some((q) => q.isFetching)}
          spinTurns={spinTurns}
          canRefresh={!setupNeeded}
          user={
            viewer && source
              ? { name: viewer.name ?? viewer.login, host: hostOf(source.baseUrl), avatarLogin: viewer.login }
              : null
          }
          onOpenSettings={() => setShowSettings(true)}
          firstLoad={firstLoad}
          wide={wide}
          compact={compact}
          onLayoutChange={chooseLayout}
          onSelectColumn={setCompactColumnId}
          columns={columns}
          activeColumnId={activeColumnId}
          setupNotice={setupNotice}
          onMoveRepo={moveRepository}
          onAddColumn={addColumn}
          onRenameColumn={renameColumn}
          onRemoveColumn={removeColumn}
        />
        {selected && !sheetMode && (
          <DetailView
            item={selected}
            onBack={backToList}
            related={related}
            detail={detail}
            onSelect={selectItem}
            onAction={runAction}
            actionBusy={action.isPending}
            onReplayJob={replayJob}
            replayingJobId={retryJob.isPending ? retryJob.variables?.stage.jobId ?? null : null}
            onCopyLink={copyLink}
            onOpen={openItem}
            onRefresh={refreshAll}
            spinTurns={spinTurns}
          />
        )}
      </div>

      {sheetMode && (
        <Sheet open={!!selected} onClose={backToList}>
          {selected && (
            <DetailView
              sheet
              item={selected}
              onBack={backToList}
              related={related}
              detail={detail}
              onSelect={selectItem}
              onAction={runAction}
              actionBusy={action.isPending}
              onReplayJob={replayJob}
              replayingJobId={retryJob.isPending ? retryJob.variables?.stage.jobId ?? null : null}
              onCopyLink={copyLink}
              onOpen={openItem}
              onRefresh={refreshAll}
              spinTurns={spinTurns}
            />
          )}
        </Sheet>
      )}

      {showSettings && (
        <Settings
          config={config}
          themeId={themeId}
          onThemeChange={setThemeId}
          layout={layout}
          onLayoutChange={chooseLayout}
          layoutForced={layoutForced}
          onLayoutForcedChange={changeForced}
          onSave={saveConfig}
          updater={updater}
          onClose={() => setShowSettings(false)}
          onTestNotification={() => {
            const event = {
              type: "new_pr" as const,
              provider: "github" as const,
              repo: "komitt/test",
              prNumber: 42,
              prTitle: "This is a test notification",
              url: "",
            };
            addToast(event);
            addNotification(event);
          }}
        />
      )}

      <ToastContainer toasts={toasts} onOpen={openFromNotification} onDismiss={dismissToast} />

      {flash && (
        <div
          key={flash.id}
          role="status"
          className="kb-toast"
          style={{
            position: "absolute",
            left: "50%",
            bottom: 24,
            transform: "translate(-50%,0)",
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            gap: 16,
            minHeight: 44,
            maxWidth: "min(640px, 90vw)",
            padding: "8px 16px",
            borderRadius: 10,
            background: flash.error ? "var(--k-failed-bg)" : "var(--txt)",
            color: flash.error ? "var(--k-failed-fg)" : "var(--bg)",
            border: flash.error ? "1px solid var(--k-failed-fg)" : "0",
            fontSize: 14,
            fontWeight: 500,
            boxShadow: "0 8px 24px rgba(0,0,0,.35)",
          }}
        >
          <span style={{ wordBreak: "break-word" }}>{flash.text}</span>
        </div>
      )}
    </div>
    </HighlightProvider>
  );
}
