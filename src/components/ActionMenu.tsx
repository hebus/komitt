import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ArrowDownToLine, Ban, Check, ChevronDown, GitMerge, GitPullRequest, LoaderCircle, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PrAction } from "../types";
import { otherActions } from "../lib/pr";
import type { Item } from "../lib/pr";

/** Icon of an action button, by action (or by label for the two disabled states of the main one). */
export const ACTION_ICON: Record<string, LucideIcon | undefined> = {
  mark_ready: GitPullRequest,
  rebase: ArrowDownToLine, // "Rebase" on GitLab, "Update branch" on GitHub: pull the target in
  retry_pipeline: RotateCcw,
  approve: Check,
  merge: GitMerge,
  "Pipeline running…": LoaderCircle,
  Blocked: Ban,
};

/** How long a first click on "Merge" waits for its confirmation. */
const CONFIRM_MS = 4000;

/** The chevron next to the main action, and the menu of the other steps the PR can take, so a
 *  PR that needs no approval can be merged right away. Renders nothing when there is none. */
export function ActionMenu({
  item,
  busy,
  onAction,
  background,
  color,
}: {
  item: Item;
  busy: boolean;
  onAction: (item: Item, action: PrAction) => void;
  /** Same colours as the main button it is attached to. */
  background: string;
  color: string;
}) {
  const actions = otherActions(item);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<PrAction | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  // Another PR starts with a closed menu.
  useEffect(() => {
    setOpen(false);
    setConfirming(null);
  }, [item.key]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    items.current.find((b) => b && !b.disabled)?.focus();
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) setConfirming(null);
  }, [open]);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);

  if (actions.length === 0) return null;

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  function onMenuKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      setOpen(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const enabled = items.current.filter((b): b is HTMLButtonElement => !!b && !b.disabled);
      if (enabled.length === 0) return;
      const at = enabled.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.key === "ArrowDown" ? 1 : -1;
      enabled[(at + step + enabled.length) % enabled.length].focus();
    }
  }

  function pick(action: PrAction, needsConfirm: boolean) {
    if (needsConfirm && confirming !== action) {
      setConfirming(action);
      return;
    }
    close(true);
    onAction(item, action);
  }

  return (
    <div ref={root} style={{ position: "relative", display: "flex" }}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        title="More actions"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 34,
          height: 40,
          padding: 0,
          border: 0,
          borderLeft: "1px solid color-mix(in srgb, currentColor 30%, transparent)",
          borderRadius: "0 8px 8px 0",
          background,
          color,
          cursor: "pointer",
        }}
      >
        <ChevronDown
          size={16}
          aria-hidden="true"
          style={{ transition: "transform .15s ease", transform: open ? "rotate(180deg)" : "none" }}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="More actions"
          onKeyDown={onMenuKeyDown}
          style={{
            position: "absolute",
            top: 46,
            right: 0,
            zIndex: 20,
            minWidth: 230,
            padding: 4,
            borderRadius: 10,
            background: "var(--side)",
            border: "1px solid var(--bd)",
            boxShadow: "0 12px 32px rgba(0,0,0,.35)",
          }}
        >
          {actions.map((a, i) => {
            const Icon = ACTION_ICON[a.action];
            const sure = confirming === a.action;
            const disabled = !a.enabled || busy;
            return (
              <button
                key={a.action}
                ref={(el) => {
                  items.current[i] = el;
                }}
                type="button"
                role="menuitem"
                disabled={disabled}
                title={a.reason}
                onClick={() => pick(a.action, !!a.confirm)}
                className="kb-menuitem"
                data-sure={sure || undefined}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  minHeight: 36,
                  padding: "6px 10px",
                  border: 0,
                  borderRadius: 7,
                  background: sure ? "var(--verm)" : "transparent",
                  color: sure ? "var(--on-verm)" : disabled ? "var(--sub)" : "var(--txt)",
                  opacity: disabled ? 0.65 : 1,
                  fontFamily: "inherit",
                  fontSize: 13,
                  fontWeight: 500,
                  textAlign: "left",
                  cursor: disabled ? "not-allowed" : "pointer",
                }}
              >
                {Icon && <Icon size={16} aria-hidden="true" style={{ flex: "none" }} />}
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span>{sure ? "Confirm merge?" : a.label}</span>
                  {a.reason && <span style={{ fontSize: 11, fontWeight: 400, color: "var(--sub)" }}>{a.reason}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
