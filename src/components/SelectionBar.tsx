import { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { SelectedPR } from "../lib/slack";
import { formatClipboardHtml, formatClipboardText } from "../lib/slack";

interface Props {
  items: SelectedPR[];
  onClear: () => void;
}

type Feedback = { kind: "ok" | "error"; text: string } | null;

export function SelectionBar({ items, onClear }: Props) {
  const [feedback, setFeedback] = useState<Feedback>(null);

  function flash(next: Feedback) {
    setFeedback(next);
    setTimeout(() => setFeedback(null), 3000);
  }

  async function copy() {
    const text = formatClipboardText(items);
    try {
      // Rich text so that the links are clickable once pasted in Slack.
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([formatClipboardHtml(items)], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      flash({ kind: "ok", text: "Copied" });
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        flash({ kind: "ok", text: "Copied" });
      } catch {
        flash({ kind: "error", text: "Clipboard unavailable" });
      }
    }
  }

  return (
    <div
      className="flex items-center justify-between gap-3 px-3.5 py-1.5"
      style={{ background: "var(--raised)", borderTop: "1px solid var(--line)", color: "var(--txt)" }}
    >
      <span className="text-sm">
        <span className="font-semibold">{items.length}</span> selected
      </span>
      <div className="flex items-center gap-2">
        {feedback && (
          <span
            className={`text-xs ${feedback.kind === "ok" ? "text-[var(--k-ok-fg)]" : "text-[var(--k-failed-fg)]"}`}
          >
            {feedback.kind === "ok" && <Check size={12} className="inline mr-1" />}
            {feedback.text}
          </span>
        )}
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors bg-[var(--sel)] hover:bg-[var(--line)] text-[var(--txt)]"
        >
          <Copy size={12} />
          Copy for Slack
        </button>
        <button
          type="button"
          onClick={onClear}
          title="Clear selection"
          className="p-1.5 text-[var(--sub)] hover:text-[var(--txt)] transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
