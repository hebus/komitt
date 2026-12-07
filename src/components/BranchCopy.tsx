import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { Check, Copy, GitBranch } from "lucide-react";

/** The source branch of a PR / MR: a click copies its name to the clipboard.
 *
 *  A `span` with `role="button"` rather than a `<button>`: in the sidebar it sits inside the row's
 *  button, where a real button can't nest. */
export function BranchCopy({
  branch,
  showIcon = true,
  style,
}: {
  branch: string;
  /** The branch glyph before the name; off where the surroundings already draw one. */
  showIcon?: boolean;
  style?: CSSProperties;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(branch);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard not reachable: nothing to confirm.
    }
  }

  function onClick(e: MouseEvent) {
    // Not the row's own click: this copies, it doesn't select the PR.
    e.stopPropagation();
    void copy();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    void copy();
  }

  const Icon = copied ? Check : Copy;
  return (
    <span
      role="button"
      tabIndex={-1}
      className="kb-branchcopy kb-mono"
      title={copied ? "Copied" : `Copy branch name: ${branch}`}
      aria-label={`Copy branch name ${branch}`}
      onClick={onClick}
      onKeyDown={onKeyDown}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        minWidth: 0,
        maxWidth: "100%",
        fontSize: 11,
        color: copied ? "var(--ok, var(--sub))" : "var(--sub)",
        cursor: "pointer",
        ...style,
      }}
    >
      {showIcon && <GitBranch size={12} aria-hidden="true" style={{ flex: "none" }} />}
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{branch}</span>
      <Icon size={12} aria-hidden="true" className="kb-branchcopy-icon" style={{ flex: "none", opacity: copied ? 1 : undefined }} />
    </span>
  );
}
