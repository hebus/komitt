import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CSSProperties, ReactNode } from "react";
import type { ColumnConfig, FilterStatus, Label, PullRequest, RepositoryConfig } from "../types";
import { prTerm, providerLabel, timeAgo } from "../types";
import {
  SEGMENT_KINDS,
  TABS,
  avatarFor,
  chipText,
  countFor,
  displayLogin,
  groupByBranch,
  isApproved,
  isBot,
  kindOf,
  kindVars,
  labelDot,
  matchesFilter,
  matchesSearch,
  prKey,
} from "../lib/pr";
import type { Item } from "../lib/pr";
import { ProviderIcon } from "./ProviderIcon";
import { BranchCopy } from "./BranchCopy";
import { PrNumberLink } from "./PrNumberLink";
import { KomittLoader } from "./Logo";
import { Bot, Check, ChevronLeft, ChevronRight, Coffee, Columns3, ExternalLink, GripVertical, Plus, Smartphone, X } from "lucide-react";
import type { LayoutMode } from "../lib/layout";
import { columnTarget } from "../lib/reorder";
import { ReorderGhost } from "./ReorderGhost";
import { useReorder } from "../hooks/useReorder";
import { useStoredFlags } from "../hooks/useStoredFlags";
import { SelectionBar } from "./SelectionBar";
import { useSelection } from "../hooks/useSelection";
import { useHighlight } from "../hooks/useHighlights";
import { textVars } from "../lib/highlight";

const svgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  style: { flex: "none" } as CSSProperties,
};

const SIDEBAR_MIN = 440;
const TAB_GAP = 2;
const TAB_PAD = 3;
/** Horizontal padding of the category row (each side), the sidebar's right border is the +1. */
const ROW_PAD = 10;

/** Width a tab button would take on its own: label + badge, without the flex stretch. */
function naturalWidth(button: HTMLElement): number {
  const style = getComputedStyle(button);
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const gap = parseFloat(style.columnGap) || 0;
  let content = 0;
  let placed = 0; // flex items actually laid out (the gap sits between those only)
  const nodes = Array.from(button.childNodes);
  nodes.forEach((n) => {
    // The active-tab highlight is absolutely positioned decoration, not content.
    if (n.nodeType === Node.ELEMENT_NODE && getComputedStyle(n as HTMLElement).position === "absolute") return;
    if (n.nodeType === Node.TEXT_NODE) {
      const range = document.createRange();
      range.selectNodeContents(n);
      content += range.getBoundingClientRect().width;
    } else {
      content += (n as HTMLElement).getBoundingClientRect().width;
    }
    if (placed++ > 0) content += gap;
  });
  return content + padding;
}

export function RefreshIcon({ size = 18, spinning = false }: { size?: number; spinning?: boolean }) {
  return (
    <svg {...svgProps} width={size} height={size} className={spinning ? "kb-spin" : undefined}>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  );
}

/** Square refresh button; the icon turns once per click. Size and border come from the caller. */
function RefreshButton({
  onClick,
  disabled,
  refreshing,
  spinTurns,
  style,
}: {
  onClick: () => void;
  disabled: boolean;
  refreshing: boolean;
  spinTurns: number;
  style: CSSProperties;
}) {
  return (
    <button
      className="kb-ib kb-iconbtn"
      aria-label="Refresh"
      title="Refresh"
      disabled={disabled}
      onClick={onClick}
      style={{ ...style, viewTransitionName: "kb-refresh", opacity: disabled ? 0.4 : refreshing ? 0.6 : 1 }}
    >
      <span style={{ display: "flex", transform: `rotate(${spinTurns * 360}deg)`, transition: "transform .6s ease" }}>
        <RefreshIcon />
      </span>
    </button>
  );
}

const LAYOUT_CHOICES: { id: LayoutMode; label: string; icon: typeof Columns3 }[] = [
  { id: "board", label: "Board layout", icon: Columns3 },
  { id: "compact", label: "Compact layout", icon: Smartphone },
];

/** Switches between the board and the compact layout; the same choice as in the settings.
 *  Dashboard: both layouts side by side, the current one lit. Compact (little room): one button for the other one. */
function LayoutToggle({
  layout,
  onChange,
  inline = false,
  style,
}: {
  layout: LayoutMode;
  onChange: (mode: LayoutMode) => void;
  /** One button that switches to the other layout, instead of the two-segment control. */
  inline?: boolean;
  style?: CSSProperties;
}) {
  if (inline) {
    const other = LAYOUT_CHOICES.find((c) => c.id !== layout)!;
    return (
      <button
        className="kb-ib kb-iconbtn"
        aria-label={`Switch to the ${other.label.toLowerCase()}`}
        title={`Switch to the ${other.label.toLowerCase()}`}
        onClick={() => onChange(other.id)}
        style={{ width: 36, height: 36, borderRadius: 8, ...style }}
      >
        <other.icon size={18} aria-hidden="true" />
      </button>
    );
  }
  return (
    <div
      role="radiogroup"
      aria-label="Layout"
      style={{
        display: "flex",
        gap: TAB_GAP,
        padding: TAB_PAD,
        height: 40,
        boxSizing: "border-box",
        // Same look as the refresh button next to it: no fill, the sidebar's line colour.
        background: "transparent",
        border: "1px solid var(--line)",
        borderRadius: 10,
        ...style,
      }}
    >
      {LAYOUT_CHOICES.map((c) => {
        const on = c.id === layout;
        return (
          <button
            key={c.id}
            role="radio"
            aria-checked={on}
            aria-label={c.label}
            title={c.label}
            className={on ? undefined : "kb-ib"}
            onClick={() => !on && onChange(c.id)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              border: 0,
              borderRadius: 7,
              // The lit one carries the refresh button's hover tint, outlined to tell it from a hover.
              background: on ? "var(--raised)" : "transparent",
              boxShadow: on ? "inset 0 0 0 1px var(--ring)" : "none",
              color: on ? "var(--txt)" : "var(--sub2)",
              cursor: on ? "default" : "pointer",
              transition: "color .15s ease, background .15s ease, box-shadow .15s ease",
            }}
          >
            <c.icon size={16} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

function PrIcon({ color }: { color: string }) {
  return (
    <svg {...svgProps} width={16} height={16} style={{ ...svgProps.style, color }}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="18" cy="18" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7" />
      <path d="M6 9v12" />
    </svg>
  );
}

export interface RepoState {
  repo: RepositoryConfig;
  label: string;
  items: Item[];
  error: string | null;
  lastUpdated: string | null;
  loading: boolean;
  /** Dashboard column the repository sits in (always an existing one). */
  columnId: string;
  /** The repository's home page on its provider's website. */
  webUrl: string;
}

interface Props {
  repos: RepoState[];
  /** Every item of the account (tab counts do not depend on search or tab). */
  allItems: Item[];
  search: string;
  onSearchChange: (v: string) => void;
  tab: FilterStatus;
  onTabChange: (t: FilterStatus) => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  /** Counter bumped on each refresh click: the icon turns once per click. */
  spinTurns: number;
  canRefresh: boolean;
  user: { name: string; host: string; avatarLogin: string } | null;
  onOpenSettings: () => void;
  firstLoad: boolean;
  /** Wide list (nothing open): the list fills the window as a board of columns of repository cards.
   *  Otherwise the split view: a flat 440px sidebar next to the content view. */
  wide: boolean;
  /** Dashboard columns in display order (the first is the root one, which can't be deleted). */
  columns: ColumnConfig[];
  /** Split view: the only column shown, the one holding the open PR. Compact: the column picked in the switcher. */
  activeColumnId: string | null;
  /** Phone layout: the list fills the window, one column at a time (a switcher picks it). */
  compact?: boolean;
  /** The board/compact toggle (the dashboard's top right, next to Refresh, and the search row in compact). */
  onLayoutChange?: (mode: LayoutMode) => void;
  onSelectColumn?: (id: string) => void;
  /** Replaces the list when the app still needs a token or a repository. */
  setupNotice?: ReactNode;
  /** Wide list only: a repository card was dropped onto another card (`toId` = its id) or onto a column (`col:<id>`). */
  onMoveRepo?: (fromId: string, toId: string) => void;
  onAddColumn?: (name: string) => void;
  onRenameColumn?: (id: string, name: string) => void;
  onRemoveColumn?: (id: string) => void;
}

/** Height of the bar at the top holding the user badge and the settings button. */
const ACCOUNT_BAR_H = 66;

export function Sidebar({
  repos,
  allItems,
  search,
  onSearchChange,
  tab,
  onTabChange,
  selectedKey,
  onSelect,
  onRefresh,
  refreshing,
  spinTurns,
  canRefresh,
  user,
  onOpenSettings,
  firstLoad,
  wide,
  columns,
  activeColumnId,
  compact = false,
  onLayoutChange,
  onSelectColumn,
  setupNotice,
  onMoveRepo,
  onAddColumn,
  onRenameColumn,
  onRemoveColumn,
}: Props) {
  const reorder = useReorder(wide ? onMoveRepo : undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  // Folded repositories (by id) and target branches (`${repoId}/${branch}`). Kept here so they
  // survive a filter change, and stored so they come back at the next launch.
  const [collapsed, toggleCollapsed] = useStoredFlags("komitt.folded.repos");
  const [foldedBranches, toggleFoldedBranch] = useStoredFlags("komitt.folded.branches");

  // The sidebar is never narrower than the tab control: it measures the tabs'
  // natural width (buttons + gaps + padding + the row's own padding) and grows
  // past SIDEBAR_MIN when the counts need more room.
  const tabsRef = useRef<HTMLDivElement>(null);
  const [tabsWidth, setTabsWidth] = useState(0);
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const measure = () => {
      const buttons = Array.from(el.children) as HTMLElement[];
      // Natural width of each button, whatever the stretch applied to fill the row.
      const natural = buttons.reduce((sum, b) => sum + naturalWidth(b), 0);
      setTabsWidth(
        Math.ceil(natural + TAB_GAP * Math.max(0, buttons.length - 1) + TAB_PAD * 2 + 2 + ROW_PAD * 2 + 1),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [allItems]);
  const sidebarWidth = Math.max(SIDEBAR_MIN, tabsWidth);

  // Ctrl+K focuses the search field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visible = useMemo(
    () =>
      repos.map((r) => ({
        ...r,
        shown: r.items.filter((i) => matchesFilter(i, tab) && matchesSearch(i, search)),
      })),
    [repos, tab, search],
  );
  const hasAny = visible.some((r) => r.shown.length > 0);
  const hasFilters = search.length > 0 || tab !== "all";
  const lastUpdated = repos
    .map((r) => r.lastUpdated)
    .filter((d): d is string => !!d)
    .sort()
    .pop();

  const renderRepo = (r: (typeof visible)[number]) => {
    const hidden = hasFilters && r.shown.length === 0 && !r.error;
    return (
      <div
        key={r.repo.id}
        data-reorder-id={wide && onMoveRepo ? r.repo.id : undefined}
        style={{ display: hidden ? "none" : undefined }}
      >
        <RepoSection
          drag={
            wide && onMoveRepo
              ? {
                  dragging: reorder.dragId === r.repo.id,
                  over: reorder.overId === r.repo.id,
                  handleProps: reorder.handleProps(r.repo.id, r.label),
                }
              : undefined
          }
          state={r}
          shown={r.shown}
          collapsed={!!collapsed[r.repo.id]}
          onToggle={() => toggleCollapsed(r.repo.id)}
          branchFolded={(branch) => !!foldedBranches[`${r.repo.id}/${branch}`]}
          onToggleBranch={(branch) => toggleFoldedBranch(`${r.repo.id}/${branch}`)}
          selectedKey={selectedKey}
          onSelect={onSelect}
          card={wide}
          hidden={hidden}
        />
      </div>
    );
  };

  const emptyState = (
    <div style={{ padding: "56px 24px", textAlign: "center", color: "var(--sub)", fontSize: 14 }}>
      <div style={{ fontWeight: 600, color: "var(--txt)", marginBottom: 6, fontSize: 15 }}>
        {hasFilters ? "No pull requests match" : "Nothing to review"}
      </div>
      <div style={{ marginBottom: hasFilters ? 18 : 0 }}>
        {hasFilters ? "Try another search or switch tab." : "There are no open pull requests or merge requests."}
      </div>
      {hasFilters && (
        <button
          onClick={() => {
            onSearchChange("");
            onTabChange("all");
          }}
          style={{
            height: 36,
            padding: "0 14px",
            border: "1px solid var(--bd)",
            borderRadius: 8,
            background: "transparent",
            color: "var(--txt)",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          Clear filters
        </button>
      )}
    </div>
  );

  return (
    <aside
      style={{
        position: "relative",
        viewTransitionName: "kb-aside",
        flex: wide || compact ? "1 1 100%" : "0 0 auto",
        width: wide || compact ? undefined : sidebarWidth,
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        background: wide ? "var(--bg)" : "var(--side)",
        borderRight: wide || compact ? "0" : "1px solid var(--line)",
      }}
    >
      {/* Account bar: the user badge and the settings button, at the top. */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          flex: "none",
          height: ACCOUNT_BAR_H,
          viewTransitionName: "kb-account",
          padding: "0 8px 0 14px",
          borderBottom: "1px solid var(--line)",
          background: "var(--side)",
        }}
      >
        {user ? (
          <>
            <Avatar login={user.avatarLogin} size={30} fontSize={12} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 500,
                  color: "var(--txt)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {user.name}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--sub)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {user.host}
              </div>
            </div>
          </>
        ) : (
          <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: "var(--sub)" }}>
            {lastUpdated ? `Updated ${timeAgo(lastUpdated)}` : "Not connected"}
          </div>
        )}
        {/* Wide and compact lists: the layout toggle and the refresh button live in the header, left of Settings. */}
        {wide && onLayoutChange && <LayoutToggle layout="board" onChange={onLayoutChange} style={{ viewTransitionName: "kb-layout" }} />}
        {compact && onLayoutChange && <LayoutToggle layout="compact" onChange={onLayoutChange} inline style={{ width: 40, height: 40 }} />}
        {(wide || compact) && (
          <RefreshButton
            onClick={onRefresh}
            disabled={!canRefresh}
            refreshing={refreshing}
            spinTurns={spinTurns}
            style={{ width: 40, height: 40, border: "1px solid var(--line)", borderRadius: 10 }}
          />
        )}
        <button
          className="kb-ib kb-iconbtn"
          aria-label="Settings"
          onClick={onOpenSettings}
          style={{ width: 40, height: 40, borderRadius: 8 }}
        >
          <svg {...svgProps} width={18} height={18}>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </div>

      {/* Search + categories. Wide: stacked and centred, both as wide as the toggle. */}
      <div
        style={
          wide
            ? {
                // Wide: search and filters side by side; the filters drop to the next line when narrow.
                display: "flex",
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 12,
                margin: "20px 0 0",
                alignSelf: "center",
                // Explicit width: a shrink-to-fit wrapper collapses to the tabs' width and forces the wrap.
                width: "min(calc(100% - 80px), 960px)",
                flex: "none",
              }
            : { display: "contents" }
        }
      >
      {/* Search row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          height: 47,
          flex: "none",
          padding: "0 8px 0 16px",
          viewTransitionName: "kb-search",
          margin: 0,
          ...(wide ? { flex: "1 1 340px", minWidth: 0 } : {}),
          border: wide ? "1px solid var(--line)" : 0,
          borderBottom: "1px solid var(--line)",
          borderRadius: wide ? 12 : 0,
          background: wide ? "var(--side)" : "transparent",
        }}
      >
        <svg {...svgProps} width={18} height={18} style={{ ...svgProps.style, color: "var(--sub2)" }}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <label
          htmlFor="kb-search"
          style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}
        >
          Search pull requests and merge requests
        </label>
        <input
          id="kb-search"
          ref={searchRef}
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onSearchChange("");
          }}
          placeholder="Search PRs / MRs…  (!123, #ES-123)"
          title="Words are combined. !123: the PR/MR number. #ES-123: a ticket id in the title, branches or description."
          style={{
            flex: 1,
            minWidth: 0,
            height: 36,
            background: "transparent",
            border: 0,
            outline: "none",
            color: "var(--txt)",
            fontFamily: "inherit",
            fontSize: 15,
          }}
        />
        {search.length > 0 ? (
          <button
            className="kb-ib kb-iconbtn"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
            style={{ width: 32, height: 32, borderRadius: 8 }}
          >
            <svg {...svgProps} width={16} height={16}><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        ) : (
          <span
            className="kb-mono"
            style={{
              fontSize: 12,
              color: "var(--sub2)",
              border: "1px solid var(--bd)",
              borderRadius: 5,
              padding: "3px 7px",
            }}
          >
            Ctrl K
          </span>
        )}
        {!wide && !compact && (
          <RefreshButton
            onClick={onRefresh}
            disabled={!canRefresh}
            refreshing={refreshing}
            spinTurns={spinTurns}
            style={{ width: 36, height: 36, borderRadius: 8 }}
          />
        )}
      </div>

      {/* Category row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          flex: "none",
          padding: wide ? 0 : `6px ${ROW_PAD}px`,
          margin: 0,
          maxWidth: "100%",
          borderBottom: wide ? 0 : "1px solid var(--line)",
        }}
      >
        <div
          ref={tabsRef}
          style={{
            viewTransitionName: "kb-tabs",
            display: "flex",
            gap: TAB_GAP,
            padding: TAB_PAD,
            background: "var(--raised)",
            border: "1px solid var(--line)",
            borderRadius: 9,
            flex: wide ? "0 0 auto" : "1 1 auto",
            minWidth: 0,
            // Wide: scrolls sideways if the window is narrower than the toggle. Split: the
            // sidebar grows to fit, so it never needs to.
            overflowX: wide ? "auto" : "visible",
          }}
        >
          {TABS.map((t) => {
            const on = t.id === tab;
            const badge = t.badge ? kindVars(t.badge) : null;
            return (
              <button
                key={t.id}
                className="kb-tab"
                aria-pressed={on}
                onClick={() => onTabChange(t.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  height: 32,
                  padding: "0 8px",
                  border: 0,
                  borderRadius: 6,
                  position: "relative",
                  isolation: "isolate",
                  background: "transparent",
                  color: on ? "var(--txt)" : "var(--sub2)",
                  fontFamily: "inherit",
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flex: "1 1 auto",
                  justifyContent: "center",
                }}
              >
                {/* The highlight is its own element so it can glide from tab to tab (view transition). */}
                {on && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: -1,
                      borderRadius: 6,
                      background: "var(--bg)",
                      boxShadow: "0 0 0 1px var(--ring)",
                      viewTransitionName: "kb-tab-pill",
                    }}
                  />
                )}
                {/* The label is a transition layer of its own, stacked above the pill (index.css):
                    otherwise the pill's layer, which is opaque, paints over the text while it glides. */}
                <span
                  style={
                    {
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      viewTransitionName: `kb-tab-label-${t.id}`,
                      viewTransitionClass: "kb-tab-label",
                    } as CSSProperties
                  }
                >
                  {t.label}
                  {badge && (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        minWidth: 18,
                        height: 18,
                        padding: "0 5px",
                        borderRadius: 9,
                        background: badge.bg,
                        color: badge.fg,
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {countFor(allItems, t.id)}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {compact && columns.length > 1 && (
        <ColumnSwitcher columns={columns} repos={repos} activeId={activeColumnId} onSelect={(id) => onSelectColumn?.(id)} />
      )}

      </div>

      {/* List */}
      {/* The parent carries the breathing room (wide: below the toggle, above the footer),
          so the scrolling area stops short of both borders instead of touching them. */}
      <div
        style={{
          flex: "1 1 0",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          padding: wide ? "12px 0 20px" : 0,
        }}
      >
        {setupNotice || firstLoad || (wide && !hasAny && hasFilters && repos.every((r) => !r.error)) ? (
          <div className="kb-scroll" style={{ flex: "1 1 0", minHeight: 0, overflowY: "auto" }}>
            {setupNotice ??
              (firstLoad ? (
                <div style={{ display: "flex", justifyContent: "center", padding: "64px 0" }}>
                  <KomittLoader size={96} />
                </div>
              ) : (
                emptyState
              ))}
          </div>
        ) : wide ? (
          <Board
            columns={columns}
            repos={visible}
            reorder={reorder}
            canReorder={!!onMoveRepo}
            renderRepo={renderRepo}
            onAddColumn={onAddColumn}
            onRenameColumn={onRenameColumn}
            onRemoveColumn={onRemoveColumn}
          />
        ) : (
          <div className="kb-scroll" style={{ flex: "1 1 0", minHeight: 0, overflowY: "auto" }}>
            {visible.filter((r) => r.columnId === activeColumnId).map((r) => renderRepo(r))}
            {!hasAny && repos.every((r) => !r.error) && emptyState}
          </div>
        )}
      </div>

      <ReorderGhost drag={reorder.ghost} />

    </aside>
  );
}

export function Avatar({ login, size = 16, fontSize }: { login: string; size?: number; fontSize?: number }) {
  const a = avatarFor(login);
  return (
    <span
      aria-hidden="true"
      title={login}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        background: a.bg,
        color: a.fg,
        fontSize: fontSize ?? Math.max(8, Math.round(size * 0.45)),
        fontWeight: 700,
        flex: "none",
      }}
    >
      {isBot(login) ? <Bot size={Math.round(size * 0.6)} aria-hidden="true" /> : a.ini}
    </span>
  );
}

/** Compact layout: the columns as a row of pills, one is shown at a time. */
function ColumnSwitcher({
  columns,
  repos,
  activeId,
  onSelect,
}: {
  columns: ColumnConfig[];
  repos: RepoState[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Columns"
      className="kb-hscroll"
      style={{ display: "flex", gap: 6, flex: "none", overflowX: "auto", padding: "8px 10px", borderBottom: "1px solid var(--line)" }}
    >
      {columns.map((c) => {
        const on = c.id === activeId;
        const count = repos.filter((r) => r.columnId === c.id).reduce((n, r) => n + r.items.length, 0);
        return (
          <button
            key={c.id}
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(c.id)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              flex: "none",
              height: 30,
              padding: "0 12px",
              borderRadius: 15,
              border: `1px solid ${on ? "var(--ring)" : "var(--line)"}`,
              background: on ? "var(--bg)" : "transparent",
              color: on ? "var(--txt)" : "var(--sub)",
              fontFamily: "inherit",
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: "nowrap",
              cursor: "pointer",
            }}
          >
            {c.name}
            <span className="kb-mono" style={{ fontSize: 11, color: "var(--sub2)" }}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}

type Reorder = ReturnType<typeof useReorder>;
type VisibleRepo = RepoState & { shown: Item[] };

/** Fixed width of a dashboard column: wide enough to read a title, the author line, the labels and the status chip. */
const COLUMN_WIDTH = 440;
const COLUMN_GAP = 20;

/** The wide dashboard: kanban columns side by side. Each has a fixed width and scrolls on its own;
 *  when they don't all fit, the board scrolls sideways and carousel buttons page through them. */
function Board({
  columns,
  repos,
  reorder,
  canReorder,
  renderRepo,
  onAddColumn,
  onRenameColumn,
  onRemoveColumn,
}: {
  columns: ColumnConfig[];
  repos: VisibleRepo[];
  reorder: Reorder;
  canReorder: boolean;
  renderRepo: (r: VisibleRepo) => ReactNode;
  onAddColumn?: (name: string) => void;
  onRenameColumn?: (id: string, name: string) => void;
  onRemoveColumn?: (id: string) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  // Carousel buttons only exist while some columns are out of sight on that side.
  useEffect(() => {
    const el = scrollerRef.current;
    const inner = innerRef.current;
    if (!el || !inner) return;
    const update = () =>
      setMore({
        left: el.scrollLeft > 1,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    ro.observe(inner);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  function page(dir: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    const step = COLUMN_WIDTH + COLUMN_GAP;
    const visibleCols = Math.max(1, Math.floor(el.clientWidth / step));
    el.scrollBy({ left: dir * visibleCols * step, behavior: "smooth" });
  }

  const arrow = (side: "left" | "right"): CSSProperties => ({
    position: "absolute",
    top: "50%",
    [side]: 10,
    transform: "translateY(-50%)",
    zIndex: 5,
    width: 40,
    height: 40,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "50%",
    border: "1px solid var(--line)",
    background: "var(--raised)",
    color: "var(--txt)",
    cursor: "pointer",
    boxShadow: "0 6px 20px -4px rgba(0,0,0,.5)",
  });

  return (
    <div style={{ position: "relative", flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div ref={scrollerRef} className="kb-hscroll" style={{ flex: "1 1 0", minHeight: 0, overflowX: "auto", overflowY: "hidden" }}>
        {/* margin auto: the columns are centred while they fit, and start at the left edge once they overflow. */}
        <div
          ref={innerRef}
          style={{
            display: "flex",
            alignItems: "stretch",
            gap: COLUMN_GAP,
            width: "max-content",
            height: "100%",
            margin: "0 auto",
            padding: "8px 16px 0",
            boxSizing: "border-box",
          }}
        >
          {columns.map((col, i) => {
            const inColumn = repos.filter((r) => r.columnId === col.id);
            const over = reorder.overId === columnTarget(col.id);
            return (
              <section
                key={col.id}
                aria-label={col.name}
                style={{ flex: `0 0 ${COLUMN_WIDTH}px`, width: COLUMN_WIDTH, minHeight: 0, display: "flex", flexDirection: "column" }}
              >
                <ColumnHeader
                  column={col}
                  count={inColumn.length}
                  removable={i > 0 && !!onRemoveColumn}
                  onRename={onRenameColumn}
                  onRemove={onRemoveColumn}
                />
                {/* The whole body is the drop zone: a card dropped here lands at the end of the column. */}
                <div
                  className="kb-scroll"
                  data-reorder-id={canReorder ? columnTarget(col.id) : undefined}
                  style={{
                    flex: "1 1 0",
                    minHeight: 0,
                    overflowY: "auto",
                    borderRadius: 12,
                    background: over ? "color-mix(in srgb, var(--verm) 8%, transparent)" : "transparent",
                    boxShadow: over ? "inset 0 0 0 2px var(--verm)" : "inset 0 0 0 2px transparent",
                    transition: "background .15s ease, box-shadow .15s ease",
                  }}
                >
                  {/* The padding lives here, not on the scroller: a sticky repository header sticks to the
                      scroller's edge, so padding on the scroller would let cards scroll above the header.
                      Same 4px at both ends, so the last card ends where the scrollbar does; the space above
                      the footer comes from the list container around the board. */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "4px" }}>
                    {inColumn.map(renderRepo)}
                    {inColumn.length === 0 && (
                      <div
                        style={{
                          padding: "32px 16px",
                          border: "1px dashed var(--bd)",
                          borderRadius: 12,
                          textAlign: "center",
                          fontSize: 13,
                          color: "var(--sub2)",
                        }}
                      >
                        Drop a repository here
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
          {onAddColumn && <AddColumn onAdd={onAddColumn} />}
        </div>
      </div>
      {more.left && (
        <button className="kb-ib kb-carousel" aria-label="Previous columns" title="Previous columns" onClick={() => page(-1)} style={arrow("left")}>
          <ChevronLeft size={20} />
        </button>
      )}
      {more.right && (
        <button className="kb-ib kb-carousel" aria-label="Next columns" title="Next columns" onClick={() => page(1)} style={arrow("right")}>
          <ChevronRight size={20} />
        </button>
      )}
    </div>
  );
}

function ColumnHeader({
  column,
  count,
  removable,
  onRename,
  onRemove,
}: {
  column: ColumnConfig;
  count: number;
  removable: boolean;
  onRename?: (id: string, name: string) => void;
  onRemove?: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(column.name);

  function commit() {
    setEditing(false);
    if (draft.trim() && draft.trim() !== column.name) onRename?.(column.id, draft);
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, height: 36, flex: "none", padding: "0 4px 0 8px" }}>
      {editing ? (
        <input
          autoFocus
          aria-label="Column name"
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            padding: "0 8px",
            border: "1px solid var(--ring)",
            borderRadius: 6,
            background: "var(--raised)",
            color: "var(--txt)",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 600,
            outline: "none",
          }}
        />
      ) : (
        <span
          title={onRename ? "Double-click to rename" : undefined}
          onDoubleClick={() => {
            if (!onRename) return;
            setDraft(column.name);
            setEditing(true);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--sub)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            cursor: onRename ? "text" : "default",
          }}
        >
          {column.name}
        </span>
      )}
      <span className="kb-mono" style={{ flex: "none", fontSize: 12, color: "var(--sub2)" }}>
        {count}
      </span>
      {removable && (
        <button
          className="kb-ib kb-iconbtn"
          aria-label={`Delete column ${column.name}`}
          title="Delete column (its repositories move back to the first column)"
          onClick={() => onRemove?.(column.id)}
          style={{ width: 28, height: 28, borderRadius: 6 }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/** The ghost column at the end of the board: click, type a name, Enter. */
function AddColumn({ onAdd }: { onAdd: (name: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  function commit() {
    setAdding(false);
    if (name.trim()) onAdd(name);
    setName("");
  }

  return (
    // Centred vertically, right after the last column.
    <div style={{ flex: "0 0 auto", alignSelf: "center", width: adding ? 200 : 44 }}>
      {adding ? (
        <input
          autoFocus
          aria-label="New column name"
          placeholder="Column name"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setAdding(false);
              setName("");
            }
          }}
          style={{
            width: "100%",
            height: 36,
            padding: "0 10px",
            boxSizing: "border-box",
            border: "1px solid var(--ring)",
            borderRadius: 10,
            background: "var(--raised)",
            color: "var(--txt)",
            fontFamily: "inherit",
            fontSize: 13,
            outline: "none",
          }}
        />
      ) : (
        <button
          className="kb-ib"
          aria-label="Add column"
          title="Add column"
          onClick={() => setAdding(true)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 44,
            height: 44,
            border: "1px dashed var(--bd)",
            borderRadius: 12,
            background: "transparent",
            color: "var(--sub)",
            cursor: "pointer",
          }}
        >
          <Plus size={18} />
        </button>
      )}
    </div>
  );
}
function RepoSection({
  state,
  shown,
  collapsed,
  onToggle,
  selectedKey,
  onSelect,
  hidden,
  card,
  drag,
  branchFolded,
  onToggleBranch,
}: {
  state: RepoState;
  shown: Item[];
  collapsed: boolean;
  onToggle: () => void;
  /** Whether a target branch of this repository is folded, and how to flip it. */
  branchFolded: (branch: string) => boolean;
  onToggleBranch: (branch: string) => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  hidden: boolean;
  /** Wide list: the repository is a rounded card on the page background. */
  card: boolean;
  /** Wide list: the header is the drag handle. `over` marks the card the pointer would drop onto. */
  drag?: { dragging: boolean; over: boolean; handleProps: ReturnType<ReturnType<typeof useReorder>["handleProps"]> };
}) {
  if (hidden) return null;
  const { repo, label, items, error, lastUpdated, loading } = state;
  const pendingN = items.filter((i) => kindOf(i.pr) === "pending").length;
  const segments = SEGMENT_KINDS.map((k) => ({
    k,
    n: items.filter((i) => kindOf(i.pr) === k).length,
  })).filter((s) => s.n > 0);
  const branches = groupByBranch(shown);
  const term = prTerm(repo.provider);
  const { selected: picked, toggle: togglePick, clear: clearPicks, prune } = useSelection();
  // Drop picks whose PR left the list (merged, closed).
  useEffect(() => {
    prune(new Set(items.map((i) => i.pr.url)));
  }, [items, prune]);
  const pickedItems = items
    .filter((i) => picked.has(i.pr.url))
    .map((i) => ({ pr: i.pr, provider: repo.provider, repo: label }));

  return (
    <div
      className="kb-repo-card"
      style={{
        // Same name in both layouts: the card glides from the grid to the sidebar.
        // (Dropped during tab switches, see index.css.)
        viewTransitionName: `repo-${repo.id}`,
        border: card ? "1px solid var(--line)" : 0,
        borderBottom: "1px solid var(--line)",
        borderRadius: card ? 12 : 0,
        // `clip` rounds the card like `hidden` would, but does not turn it into a scroll
        // container, which would stop the repository header below from sticking.
        overflow: card ? "clip" : "visible",
        background: card ? "var(--side)" : "transparent",
        // Drag and drop: the grabbed card fades, the one it would swap with is outlined.
        opacity: drag?.dragging ? 0.4 : 1,
        boxShadow: drag?.over ? "0 0 0 2px var(--verm)" : "0 0 0 2px transparent",
        transition: "opacity .15s ease, box-shadow .15s ease",
      }}
    >
      {/* Sticky: the repository name (and its status bar) stays visible while its list scrolls. */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 3,
          background: "var(--side)",
          paddingBottom: collapsed ? 0 : 12,
          transition: "padding-bottom .35s ease",
        }}
      >
        <button
          className="kb-row"
          aria-expanded={!collapsed}
          onClick={onToggle}
          title={drag ? "Click to fold · drag to reorder" : undefined}
          {...drag?.handleProps}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            width: "100%",
            height: 44,
            padding: "0 14px 0 12px",
            background: "transparent",
            border: 0,
            color: "var(--txt)",
            textAlign: "left",
            fontFamily: "inherit",
            fontSize: 14,
            cursor: drag ? "grab" : "pointer",
            touchAction: drag ? "none" : undefined,
          }}
        >
          <svg
            {...svgProps}
            width={16}
            height={16}
            style={{
              ...svgProps.style,
              color: "var(--sub2)",
              transform: collapsed ? "rotate(-90deg)" : "rotate(0deg)",
              transition: "transform .3s ease",
            }}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          <ProviderIcon
            provider={repo.provider}
            size={16}
            className="shrink-0"
          />
          <span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {label}
          </span>
          {/* A span, not a button: it sits inside the header's button, where a button can't nest. */}
          <span
            role="link"
            tabIndex={0}
            className="kb-prlink"
            title={`Open ${label} in ${providerLabel(repo.provider)}`}
            aria-label={`Open ${label} in the browser`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              void invoke("open_url", { url: state.webUrl }).catch(() => {});
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              e.stopPropagation();
              void invoke("open_url", { url: state.webUrl }).catch(() => {});
            }}
            style={{ display: "inline-flex", flex: "none", padding: 4, borderRadius: 6, color: "var(--sub)", cursor: "pointer" }}
          >
            <ExternalLink size={14} aria-hidden="true" />
          </span>
          {error ? (
            <span style={{ fontSize: 12, color: "var(--k-failed-fg)", fontWeight: 600, flex: "none" }}>Error</span>
          ) : (
            <span style={{ fontSize: 12, color: "var(--k-pending-fg)", fontWeight: 600, flex: "none" }}>
              {pendingN} pending
            </span>
          )}
          <span style={{ fontSize: 12, color: "var(--sub)", flex: "none" }}>
            {loading && !lastUpdated ? "…" : lastUpdated ? timeAgo(lastUpdated) : ""}
          </span>
          {drag && <GripVertical size={14} className="kb-grip" aria-hidden="true" />}
        </button>
        <div
          role="img"
          aria-label={`${items.length} ${term === "MR" ? "merge" : "pull"} requests in ${label} by state`}
          style={{
            display: "flex",
            gap: collapsed ? 1 : 2,
            height: collapsed ? 2 : 6,
            margin: collapsed ? "0" : "2px 14px 0 46px",
            borderRadius: collapsed ? 0 : 3,
            overflow: "hidden",
            transition: "height .35s ease, margin .35s ease, gap .35s ease, border-radius .35s ease",
          }}
        >
          {segments.length === 0 ? (
            <div style={{ flex: 1, background: "var(--s-draft)", opacity: 0.4 }} />
          ) : (
            segments.map((s) => (
              <div key={s.k} style={{ flex: s.n, background: `var(--s-${s.k})` }} />
            ))
          )}
        </div>
        {pickedItems.length > 0 && !collapsed && <SelectionBar items={pickedItems} onClear={clearPicks} />}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateRows: collapsed ? "0fr" : "1fr",
          transition: "grid-template-rows .4s cubic-bezier(.4,0,.2,1)",
        }}
      >
        <div
          style={{
            overflow: "hidden",
            minHeight: 0,
            opacity: collapsed ? 0 : 1,
            visibility: collapsed ? "hidden" : "visible",
            transition: `opacity .3s ease, visibility 0s linear ${collapsed ? ".4s" : "0s"}`,
          }}
        >
          {error && (
            <div
              style={{
                margin: "0 14px 10px 14px",
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--k-failed-bg)",
                color: "var(--k-failed-fg)",
                fontSize: 12,
                wordBreak: "break-word",
              }}
            >
              {error}
            </div>
          )}
          {/* Nothing open on this repository (a filter that hides everything hides the card instead). */}
          {!error && items.length === 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
                padding: "28px 24px 32px",
                textAlign: "center",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "var(--raised)",
                  border: "1px solid var(--line)",
                  color: "var(--sub2)",
                }}
              >
                <Coffee size={20} />
              </span>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--txt)" }}>All quiet here</div>
              <div style={{ fontSize: 13, color: "var(--sub)" }}>
                No open {term === "MR" ? "merge" : "pull"} requests. Time for a coffee.
              </div>
            </div>
          )}
          {branches.map((b) => {
            const folded = branchFolded(b.name);
            return (
              <div key={b.name}>
                {/* The target branch folds its pull requests; the count stays pinned to the right. */}
                <button
                  className="kb-row"
                  aria-expanded={!folded}
                  onClick={() => onToggleBranch(b.name)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    width: "100%",
                    height: 36,
                    padding: "0 14px 0 11px",
                    // Tinted band + accent bar: the branch groups stand out from the white rows.
                    background: "color-mix(in srgb, var(--purple) 10%, var(--side))",
                    border: 0,
                    borderLeft: "3px solid var(--purple)",
                    borderTop: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line)",
                    color: "inherit",
                    textAlign: "left",
                    fontFamily: "inherit",
                    cursor: "pointer",
                  }}
                >
                  <svg
                    {...svgProps}
                    width={14}
                    height={14}
                    style={{
                      ...svgProps.style,
                      color: "var(--sub2)",
                      transform: folded ? "rotate(-90deg)" : "rotate(0deg)",
                      transition: "transform .3s ease",
                    }}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                  <svg {...svgProps} width={14} height={14} style={{ ...svgProps.style, color: "var(--purple)" }}>
                    <path d="M6 3v12" />
                    <circle cx="18" cy="6" r="3" />
                    <circle cx="6" cy="18" r="3" />
                    <path d="M18 9a9 9 0 0 1-9 9" />
                  </svg>
                  <span
                    className="kb-mono"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      fontWeight: 500,
                      color: "var(--purple)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {b.name}
                  </span>
                  <span className="kb-mono" style={{ flex: "none", fontSize: 12, color: "var(--sub)" }}>
                    {b.items.length}
                  </span>
                </button>
                <div
                  style={{
                    display: "grid",
                    gridTemplateRows: folded ? "0fr" : "1fr",
                    transition: "grid-template-rows .3s cubic-bezier(.4,0,.2,1)",
                  }}
                >
                  <div
                    style={{
                      overflow: "hidden",
                      minHeight: 0,
                      visibility: folded ? "hidden" : "visible",
                      transition: `visibility 0s linear ${folded ? ".3s" : "0s"}`,
                    }}
                  >
                    {b.items.map((item) => (
                      <PrRow
                        key={item.key}
                        item={item}
                        selected={item.key === selectedKey}
                        onSelect={onSelect}
                        checked={picked.has(item.pr.url)}
                        onToggleCheck={() =>
                          togglePick({ pr: item.pr, provider: repo.provider, repo: label })
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The PR's labels under the author line: small chips that wrap onto as many lines as needed. */
function RowLabels({ labels }: { labels: Label[] }) {
  if (labels.length === 0) return null;
  const chip = {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    height: 18,
    padding: "0 7px",
    minWidth: 0,
    maxWidth: "100%",
    borderRadius: 9,
    background: "var(--raised)",
    border: "1px solid var(--line)",
    color: "var(--sub2)",
    fontSize: 11,
    fontWeight: 500,
    whiteSpace: "nowrap",
  } as const;
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: 4, minWidth: 0 }}>
      {labels.map((l) => (
        <span key={l.name} title={l.name} style={chip}>
          <span aria-hidden="true" style={{ width: 6, height: 6, flex: "none", borderRadius: "50%", background: labelDot(l.color) }} />
          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{l.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Shown whenever the PR/MR has been approved, even if the status chip says something else
 *  (failed pipeline, conflicts, draft…) or already reads Approved/Mergeable. */
function ApprovalBadge({ pr }: { pr: PullRequest }) {
  const count = pr.approvers.length;
  if (count === 0 && !isApproved(pr)) return null;
  const c = kindVars("ok");
  const who = pr.approvers.map((a) => displayLogin(a.login)).join(", ");
  return (
    <span
      title={who ? `Approved by ${who}` : "Approved"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        flex: "none",
        height: 18,
        padding: "0 7px",
        borderRadius: 9,
        background: c.bg,
        color: c.fg,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      <Check size={11} strokeWidth={3} aria-hidden="true" />
      {count > 1 ? `Approved ×${count}` : "Approved"}
    </span>
  );
}

export function PrRow({
  item,
  selected,
  onSelect,
  checked,
  onToggleCheck,
}: {
  item: Item;
  selected: boolean;
  onSelect: (key: string) => void;
  /** Multi-selection (to copy links for Slack). Omit `onToggleCheck` to hide the checkbox. */
  checked?: boolean;
  onToggleCheck?: () => void;
}) {
  const { pr } = item;
  const kind = kindOf(pr);
  const c = kindVars(kind);
  const highlight = useHighlight(pr);
  // A text colour that reads on the tint. Only the title and author lines take it: the label chips,
  // the status chip and the icon have backgrounds of their own and keep the theme's colours.
  const textStyle = highlight?.text ? textVars(highlight.text) : undefined;
  return (
    <button
      className="kb-row"
      aria-pressed={selected}
      title="Ctrl+click to open on the provider's website"
      onClick={(e) => {
        // Ctrl/Cmd+click: straight to the PR / MR on the host, without opening it here.
        if (e.ctrlKey || e.metaKey) {
          void invoke("open_url", { url: item.pr.url }).catch(() => {});
          return;
        }
        onSelect(item.key);
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        minHeight: 56,
        padding: "8px 14px 8px 20px",
        backgroundColor: selected ? "var(--sel)" : "transparent",
        // The highlight is laid over the row colour, so the selection and the hover still show through.
        backgroundImage: highlight ? `linear-gradient(${highlight.background}, ${highlight.background})` : undefined,
        boxShadow: selected ? "inset 0 0 0 1px var(--ring)" : "none",
        border: 0,
        borderBottom: "1px solid var(--line)",
        color: "var(--txt)",
        textAlign: "left",
        fontFamily: "inherit",
        cursor: "pointer",
      }}
    >
      {onToggleCheck ? (
        // The checkbox takes the icon's place on hover (or once ticked): no extra column.
        <span className="kb-slot" data-checked={!!checked}>
          <span className="kb-slot-icon">
            <PrIcon color={c.fg} />
          </span>
          {/* A span, not an input: it sits inside the row's button. */}
          <span
            role="checkbox"
            aria-checked={!!checked}
            aria-label={`Select ${prKey(item)} ${pr.title}`}
            tabIndex={-1}
            className="kb-check"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCheck();
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              e.stopPropagation();
              onToggleCheck();
            }}
          >
            {checked && <Check size={12} strokeWidth={3} aria-hidden="true" />}
          </span>
        </span>
      ) : (
        <PrIcon color={c.fg} />
      )}
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={{ display: "flex", gap: 8, alignItems: "baseline", minWidth: 0, ...textStyle }}>
          <PrNumberLink item={item} className="kb-mono" style={{ fontSize: 12, color: "var(--sub)", flex: "none" }} />
          <span
            style={{
              minWidth: 0,
              // Long titles wrap onto several lines instead of being cut.
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              lineHeight: 1.35,
              fontSize: 14,
              fontWeight: 500,
              color: pr.isDraft ? "var(--draft)" : "var(--txt)",
            }}
          >
            {pr.title}
          </span>
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 12, color: "var(--sub)", ...textStyle }}>
          <Avatar login={pr.author.login} size={16} fontSize={8} />
          {/* Bot names can be very long: the name gives way, the time never wraps. */}
          <span
            title={pr.author.login}
            style={{ flex: "0 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {displayLogin(pr.author.login)}
          </span>
          <span aria-hidden="true" style={{ flex: "none" }}>·</span>
          <span style={{ flex: "none", whiteSpace: "nowrap" }}>{timeAgo(pr.updatedAt)}</span>
          <ApprovalBadge pr={pr} />
        </span>
        <span style={{ display: "flex", minWidth: 0 }}>
          <BranchCopy branch={pr.headRefName} />
        </span>
        <RowLabels labels={pr.labels} />
      </span>
      <span className="kb-chip" style={{ background: c.bg, color: c.fg }}>
        {chipText(pr)}
      </span>
    </button>
  );
}
