import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { LoaderCircle, RotateCcw } from "lucide-react";
import type { PipelineStage, PrDetail, PrAction } from "../types";
import { providerLabel, timeAgo } from "../types";
import {
  STAGE_LABEL,
  actionFor,
  avatarFor,
  formatDuration,
  isApproved,
  kindVars,
  labelDot,
  otherActions,
  pipelineState,
  prTermLong,
  stageKind,
} from "../lib/pr";
import type { Item, Kind } from "../lib/pr";
import { Avatar, PrRow, RefreshIcon } from "./Sidebar";
import { PrNumberLink } from "./PrNumberLink";
import { ACTION_ICON, ActionMenu } from "./ActionMenu";
import { Markdown } from "./Markdown";
import { KomittLoader } from "./Logo";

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

function Chip({ kind, children }: { kind: Kind; children: React.ReactNode }) {
  const c = kindVars(kind);
  return (
    <span className="kb-chip" style={{ background: c.bg, color: c.fg }}>
      {children}
    </span>
  );
}

/** Row holding the value of one of the four header fields (Status, Pipeline, Author, Updated):
 *  same height and centred, so chips, avatar and text line up across the columns. */
const VALUE_ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 6,
  minHeight: 24,
};

const PIPE_LABEL = { passed: "Passed", failed: "Failed", running: "Running", none: "None" } as const;
const PIPE_KIND: Record<string, Kind> = { passed: "ok", failed: "failed", running: "running", none: "draft" };

/** Scroll offsets (px) of the condensing header: condense past the first, expand under the second. */
const CONDENSE_AT = 60;
const EXPAND_AT = 10;
/** Slightly longer than the header's CSS transition (.3s). */
const CONDENSE_LOCK_MS = 450;
/** How long after an upward gesture the header may expand. */
const UP_INTENT_MS = 600;

interface Props {
  item: Item;
  /** Back to the wide list. */
  onBack: () => void;
  related: Item[];
  detail: UseQueryResult<PrDetail>;
  onSelect: (key: string) => void;
  onAction: (item: Item, action: PrAction) => void;
  actionBusy: boolean;
  /** Replays one job of the pipeline on its own. */
  onReplayJob: (item: Item, stage: PipelineStage) => void;
  /** The job being replayed right now, if any. */
  replayingJobId: number | null;
  onCopyLink: (item: Item) => void;
  onOpen: (item: Item) => void;
  onRefresh: () => void;
  spinTurns: number;
  /** Shown in a bottom sheet (compact mode): narrower padding and fewer grid columns. */
  sheet?: boolean;
}

export function DetailView({
  item,
  onBack,
  related,
  detail,
  onSelect,
  onAction,
  actionBusy,
  onReplayJob,
  replayingJobId,
  onCopyLink,
  onOpen,
  onRefresh,
  spinTurns,
  sheet = false,
}: Props) {
  const scrollRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // The condensed header is a latch, not a function of scrollTop. Condensing makes the header
  // shorter, which moves the content and can clamp scrollTop; read as a scroll position that
  // would expand it again, which moves the content back, and so on. So:
  //  - it flips at most once per CONDENSE_LOCK_MS (the CSS transition),
  //  - it condenses when scrolled down past CONDENSE_AT,
  //  - it expands only near the top AND after the user scrolled upward (wheel, keys, scrollbar),
  //    never because the layout moved the scroll position by itself.
  const latch = useRef({ scrolled: false, lockUntil: 0, upIntentAt: -Infinity, timer: 0 as unknown as ReturnType<typeof setTimeout> });
  const evaluate = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const l = latch.current;
    const now = performance.now();
    if (now < l.lockUntil) return; // a re-check is already scheduled for the end of the lock
    const y = el.scrollTop;
    let next = l.scrolled;
    if (!next && y > CONDENSE_AT) next = true;
    else if (next && y < EXPAND_AT && now - l.upIntentAt < UP_INTENT_MS) next = false;
    if (next === l.scrolled) return;
    l.scrolled = next;
    l.lockUntil = now + CONDENSE_LOCK_MS;
    setScrolled(next);
    clearTimeout(l.timer);
    l.timer = setTimeout(evaluate, CONDENSE_LOCK_MS + 20);
  }, []);

  // A new selection starts at the top, expanded.
  useEffect(() => {
    const l = latch.current;
    clearTimeout(l.timer);
    l.scrolled = false;
    l.lockUntil = 0;
    l.upIntentAt = -Infinity;
    scrollRef.current?.scrollTo({ top: 0 });
    setScrolled(false);
    setConfirming(false);
  }, [item.key]);

  useEffect(() => () => clearTimeout(latch.current.timer), []);

  // Upward intent from the keyboard (wheel and scrollbar are handled on the element).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home") {
        latch.current.upIntentAt = performance.now();
        evaluate();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [evaluate]);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  return (
    <main
      ref={scrollRef}
      onScroll={evaluate}
      onWheel={(e) => {
        if (e.deltaY < 0) {
          latch.current.upIntentAt = performance.now();
          evaluate(); // at scrollTop 0 no scroll event follows
        }
      }}
      // Grabbing the scrollbar: could be a drag upward; expanding still needs scrollTop < EXPAND_AT.
      onPointerDown={() => {
        latch.current.upIntentAt = performance.now();
      }}
      className="kb-scroll"
      style={{
        viewTransitionName: "kb-detail",
        // The browser must not "help" by shifting scrollTop when the header changes height.
        overflowAnchor: "none",
        flex: sheet ? "1 1 auto" : "999 1 560px",
        minWidth: 0,
        minHeight: 0,
        overflowY: "auto",
        padding: sheet ? "0 16px 40px" : "0 36px 56px",
        background: "var(--bg)",
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      <DetailBody
        item={item}
        onBack={onBack}
        related={related}
        detail={detail}
        scrolled={scrolled}
        confirming={confirming}
        setConfirming={setConfirming}
        onSelect={onSelect}
        onAction={onAction}
        actionBusy={actionBusy}
        onReplayJob={onReplayJob}
        replayingJobId={replayingJobId}
        onCopyLink={onCopyLink}
        onOpen={onOpen}
        onRefresh={onRefresh}
        spinTurns={spinTurns}
        sheet={sheet}
      />
    </main>
  );
}

function DetailBody({
  item,
  onBack,
  related,
  detail,
  scrolled,
  confirming,
  setConfirming,
  onSelect,
  onAction,
  actionBusy,
  onReplayJob,
  replayingJobId,
  onCopyLink,
  onOpen,
  onRefresh,
  spinTurns,
  sheet = false,
}: Props & {
  scrolled: boolean;
  confirming: boolean;
  setConfirming: (v: boolean) => void;
}) {
  const { pr } = item;
  const pipe = pipelineState(pr);
  const act = actionFor(item);
  const approved = isApproved(pr);
  const author = avatarFor(pr.author.login);
  const data = detail.data;
  const providerName = providerLabel(item.repo.provider);

  const hd = {
    pad: sheet ? (scrolled ? "10px 16px" : "12px 16px 12px") : scrolled ? "10px 36px" : "28px 36px 16px",
    border: scrolled ? "var(--line)" : "transparent",
    titleMt: scrolled ? 4 : 14,
    titleSize: scrolled ? 15 : 22,
  };

  const mainDisabled = !act.enabled || actionBusy;
  const hasMenu = otherActions(item).length > 0;
  const ActionIcon = ACTION_ICON[act.action ?? (act.enabled ? "" : act.label)];
  function runMain() {
    if (mainDisabled || !act.action) return;
    if (act.confirm && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onAction(item, act.action);
  }

  // Until the detail query answers, fall back on what the list already knows.
  const reviewers =
    data?.reviewers ??
    [
      ...pr.approvers.map((r) => ({ ...r, state: "approved" as const })),
      ...pr.requestedReviewers
        .filter((r) => !pr.approvers.some((a) => a.login === r.login))
        .map((r) => ({ ...r, state: "requested" as const })),
    ];

  return (
    <>
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          margin: sheet ? "0 -16px" : "0 -36px",
          padding: hd.pad,
          background: "var(--bg)",
          borderBottom: `1px solid ${hd.border}`,
          transition: "padding .3s ease, border-color .3s ease",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "var(--sub)", minWidth: 0 }}>
            <button
              className="kb-ib kb-iconbtn"
              aria-label="Back to the list"
              title="Back to the list"
              onClick={onBack}
              style={{ width: 32, height: 32, marginLeft: -6, borderRadius: 8 }}
            >
              <svg {...svgProps} width={18} height={18}><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <PrNumberLink item={item} focusable hoverColor="var(--verm)" style={{ color: "var(--txt)" }} />
            <span aria-hidden="true">·</span>
            <span>{prTermLong(item)}</span>
            <span aria-hidden="true">·</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.repoLabel}</span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="kb-ib kb-btn"
              aria-label="Refresh"
              title="Refresh"
              onClick={onRefresh}
              style={{ width: 40, padding: 0, justifyContent: "center" }}
            >
              <span style={{ display: "flex", transform: `rotate(${spinTurns * 360}deg)`, transition: "transform .6s ease" }}>
                <RefreshIcon />
              </span>
            </button>
            {/* Icon-only, same 40px square and 18px icon as Refresh. */}
            <button
              className="kb-ib kb-btn"
              aria-label="Copy link"
              title="Copy link"
              onClick={() => onCopyLink(item)}
              style={{ width: 40, padding: 0, justifyContent: "center" }}
            >
              <svg {...svgProps} width={18} height={18}>
                <rect x="9" y="9" width="11" height="11" rx="2" />
                <path d="M5 15V6a2 2 0 0 1 2-2h9" />
              </svg>
            </button>
            <button
              className="kb-ib kb-btn"
              aria-label={`Open in ${providerName}`}
              title={`Open in ${providerName}`}
              onClick={() => onOpen(item)}
              style={{ width: 40, padding: 0, justifyContent: "center" }}
            >
              <svg {...svgProps} width={18} height={18}>
                <path d="M14 4h6v6" />
                <path d="M20 4 10 14" />
                <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
              </svg>
            </button>
            <div style={{ display: "flex" }}>
            <button
              onClick={runMain}
              aria-disabled={mainDisabled}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                height: 40,
                padding: "0 18px",
                border: 0,
                borderRadius: hasMenu ? "8px 0 0 8px" : 8,
                background: mainDisabled ? "var(--raised)" : "var(--verm)",
                color: mainDisabled ? "var(--sub)" : "var(--on-verm)",
                fontFamily: "inherit",
                fontSize: 13,
                fontWeight: 600,
                cursor: mainDisabled ? "not-allowed" : "pointer",
              }}
            >
              {!actionBusy && ActionIcon && (
                <ActionIcon
                  size={16}
                  strokeWidth={act.action === "approve" ? 2.5 : 2}
                  className={ActionIcon === LoaderCircle ? "kb-spin" : undefined}
                  aria-hidden="true"
                />
              )}
              {actionBusy && <LoaderCircle size={16} className="kb-spin" aria-hidden="true" />}
              {actionBusy ? "Working…" : confirming ? "Confirm merge?" : act.label}
            </button>
            <ActionMenu
              item={item}
              busy={actionBusy}
              onAction={onAction}
              background={mainDisabled ? "var(--raised)" : "var(--verm)"}
              color={mainDisabled ? "var(--sub)" : "var(--on-verm)"}
            />
            </div>
          </div>
        </div>
        <h1
          title={pr.title}
          style={{
            margin: `${hd.titleMt}px 0 0`,
            fontSize: hd.titleSize,
            lineHeight: 1.3,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            color: "var(--txt)",
            whiteSpace: scrolled ? "nowrap" : "normal",
            overflow: "hidden",
            textOverflow: "ellipsis",
            transition: "font-size .3s ease, margin .3s ease",
          }}
        >
          {pr.title}
        </h1>
        {pr.labels.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateRows: scrolled ? "0fr" : "1fr",
              opacity: scrolled ? 0 : 1,
              transition: "grid-template-rows .3s ease, opacity .25s ease",
            }}
          >
            <div style={{ overflow: "hidden", minHeight: 0 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, paddingTop: 12 }}>
                {pr.labels.map((l) => (
                  <span
                    key={l.name}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      height: 24,
                      padding: "0 10px",
                      borderRadius: 12,
                      background: "var(--raised)",
                      border: "1px solid var(--line)",
                      color: "var(--sub2)",
                      fontSize: 12,
                      fontWeight: 500,
                    }}
                  >
                    <span aria-hidden="true" style={{ width: 8, height: 8, flex: "none", borderRadius: "50%", background: labelDot(l.color) }} />
                    {l.name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <section aria-label={`Selected ${prTermLong(item).toLowerCase()}`} style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div style={{ display: "grid", gridTemplateColumns: sheet ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: "24px 20px" }}>
          <div>
            <div className="kb-label" style={{ marginBottom: 6 }}>Status</div>
            <div style={VALUE_ROW}>
              {pr.isDraft && <Chip kind="draft">Draft</Chip>}
              {pr.hasConflicts && <Chip kind="conflict">Conflicts</Chip>}
              {pr.mergeable === true && <Chip kind="ok">Mergeable</Chip>}
              {approved ? (
                <Chip kind="ok">Approved</Chip>
              ) : pr.reviewDecision === "CHANGES_REQUESTED" ? (
                <Chip kind="failed">Changes requested</Chip>
              ) : (
                <Chip kind="pending">Pending review</Chip>
              )}
            </div>
          </div>
          <div>
            <div className="kb-label" style={{ marginBottom: 6 }}>Pipeline</div>
            <div style={VALUE_ROW}>
              <Chip kind={PIPE_KIND[pipe]}>{PIPE_LABEL[pipe]}</Chip>
            </div>
          </div>
          {/* minWidth 0: a grid cell would otherwise grow to its longest word and push the columns. */}
          <div style={{ minWidth: 0 }}>
            <div className="kb-label" style={{ marginBottom: 6 }}>Author</div>
            <div style={{ ...VALUE_ROW, gap: 8, flexWrap: "nowrap", minWidth: 0, fontSize: 14, fontWeight: 500 }}>
              <span
                aria-hidden="true"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  background: author.bg,
                  color: author.fg,
                  fontSize: 10,
                  fontWeight: 700,
                  flex: "none",
                }}
              >
                {author.ini}
              </span>
              <span title={pr.author.login} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {pr.author.login}
              </span>
            </div>
          </div>
          <div>
            <div className="kb-label" style={{ marginBottom: 6 }}>Updated</div>
            <div style={{ ...VALUE_ROW, fontSize: 14, fontWeight: 500 }}>{timeAgo(pr.updatedAt)}</div>
          </div>
        </div>

        {/* Source → target */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            padding: "14px 16px",
            background: "var(--side)",
            border: "1px solid var(--line)",
            borderRadius: 12,
          }}
        >
          <svg {...svgProps} width={16} height={16} style={{ ...svgProps.style, color: "var(--purple)" }}>
            <path d="M6 3v12" />
            <circle cx="18" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
          <span className="kb-mono" style={{ fontSize: 12, color: "var(--txt)", wordBreak: "break-all" }}>
            {pr.headRefName}
          </span>
          <svg width={120} height={20} viewBox="0 0 120 20" aria-hidden="true" style={{ flex: "none" }}>
            <path d="M2 10 H100" stroke="var(--ring)" strokeWidth={2} strokeLinecap="round" />
            <path d="M40 10 H100" stroke="var(--verm)" strokeWidth={2} strokeLinecap="round" opacity={0.55} />
            <circle cx={108} cy={10} r={6} fill="var(--verm)" />
          </svg>
          <span className="kb-mono" style={{ fontSize: 12, color: "var(--purple)", fontWeight: 500 }}>
            {pr.baseRefName}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: sheet ? "minmax(0,1fr)" : "repeat(2,minmax(0,1fr))", gap: 20 }}>
          <div>
            <div className="kb-label">Pipeline stages</div>
            <ul className="kb-card">
              {data && data.pipelineStages.length > 0 ? (
                data.pipelineStages.map((s) => {
                  const k = stageKind(s.status);
                  // A finished job the host can run again on its own.
                  const replayable = (s.status === "passed" || s.status === "failed") && s.jobId !== null;
                  const replaying = replayingJobId !== null && replayingJobId === s.jobId;
                  return (
                    <li key={s.jobId ?? s.name}>
                      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: `var(--s-${k})`, flex: "none" }} />
                      <span style={{ flex: 1, fontWeight: 500, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.name}
                      </span>
                      <span style={{ color: `var(--k-${k}-fg)`, fontWeight: 600, fontSize: 12 }}>{STAGE_LABEL[s.status]}</span>
                      <span className="kb-mono" style={{ fontSize: 12, color: "var(--sub)", minWidth: 52, textAlign: "right" }}>
                        {s.status === "passed" || s.status === "failed" ? formatDuration(s.durationSecs) : "—"}
                      </span>
                      {/* Fixed slot, so the durations line up whether or not the button is there. */}
                      <span style={{ width: 28, flex: "none", display: "flex", justifyContent: "center" }}>
                        {replayable && (
                          <button
                            className="kb-ib kb-iconbtn"
                            aria-label={`Replay ${s.name}`}
                            title={`Replay ${s.name}`}
                            disabled={replayingJobId !== null}
                            onClick={() => onReplayJob(item, s)}
                            style={{ width: 28, height: 28, borderRadius: 7, opacity: replayingJobId !== null && !replaying ? 0.4 : 1 }}
                          >
                            {replaying ? (
                              <LoaderCircle size={14} className="kb-spin" aria-hidden="true" />
                            ) : (
                              <RotateCcw size={14} aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })
              ) : (
                <li style={{ color: "var(--sub)" }}>{emptyText(detail, "No pipeline stages")}</li>
              )}
            </ul>
          </div>
          <div>
            <div className="kb-label">Reviewers</div>
            <ul className="kb-card">
              {reviewers.length > 0 ? (
                reviewers.map((r) => {
                  const ok = r.state === "approved";
                  const bad = r.state === "changes_requested";
                  const k: Kind = ok ? "ok" : bad ? "failed" : "draft";
                  return (
                    <li key={r.login}>
                      <Avatar login={r.login} size={22} fontSize={10} />
                      <span style={{ flex: 1, fontWeight: 500, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.login}
                      </span>
                      <span className="kb-chip" style={{ background: `var(--k-${k}-bg)`, color: `var(--k-${k}-fg)` }}>
                        {ok ? "Approved" : bad ? "Changes requested" : "Requested"}
                      </span>
                    </li>
                  );
                })
              ) : (
                <li style={{ color: "var(--sub)" }}>{emptyText(detail, "No reviewers")}</li>
              )}
            </ul>
          </div>
        </div>

        <div>
          <div className="kb-label">Description</div>
          {data?.description.trim() ? (
            <Markdown>{data.description.trim()}</Markdown>
          ) : (
            <div className="kb-desc" style={{ color: "var(--sub)" }}>
              {emptyText(detail, "No description.")}
            </div>
          )}
        </div>

        <div>
          <div className="kb-label">Activity</div>
          <ul className="kb-card">
            {data && data.activity.length > 0 ? (
              data.activity.map((ev, i) => (
                <li key={`${ev.time}-${i}`}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ring)", flex: "none" }} />
                  <span style={{ flex: 1, minWidth: 0 }}>{ev.text}</span>
                  <span style={{ fontSize: 12, color: "var(--sub)" }}>{timeAgo(ev.time)}</span>
                </li>
              ))
            ) : (
              <li style={{ color: "var(--sub)" }}>{emptyText(detail, "No activity yet")}</li>
            )}
          </ul>
        </div>
      </section>

      {related.length > 0 && (
        <section
          aria-label={`Other ${prTermLong(item).toLowerCase()}s on this branch`}
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--sub)" }}>
            <span style={{ fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>Also on</span>
            <span className="kb-mono" style={{ color: "var(--purple)" }}>{pr.baseRefName}</span>
          </div>
          <div style={{ border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden", background: "var(--side)" }}>
            {related.map((r) => (
              <PrRow key={r.key} item={r} selected={false} onSelect={onSelect} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** Placeholder of a section whose data has not arrived yet: the loader while it is being
 *  fetched, a short sentence once we know there is nothing (or that it failed). */
function emptyText(detail: UseQueryResult<PrDetail>, empty: string): React.ReactNode {
  if (detail.isLoading) {
    return (
      <span style={{ display: "inline-flex", margin: "8px 0" }} role="status" aria-label="Loading">
        <KomittLoader size={32} />
      </span>
    );
  }
  if (detail.isError) return "Could not load this section.";
  return empty;
}
