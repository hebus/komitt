import { GripVertical, Plus, Trash2 } from "lucide-react";
import type { Highlight, HighlightTarget } from "../types";
import { generateId } from "../types";
import {
  HIGHLIGHT_PALETTE,
  INTENSITY_DEFAULT,
  INTENSITY_MAX,
  INTENSITY_MIN,
  highlightError,
  isPaletteColor,
  isValidColor,
  resolveHighlight,
  themeColors,
} from "../lib/highlight";
import { reorderById } from "../lib/reorder";
import { useReorder } from "../hooks/useReorder";
import { ReorderGhost } from "./ReorderGhost";

const inputCls =
  "px-2 py-1.5 bg-[var(--c-bg)] border border-[var(--c-border)] rounded text-sm text-[var(--c-text)] placeholder-[var(--c-text-subtle)] focus:outline-none focus:border-[var(--c-accent)]";

function RuleRow({
  rule,
  rank,
  drag,
  theme,
  onUpdate,
  onRemove,
}: {
  rule: Highlight;
  theme: ReturnType<typeof themeColors>;
  /** 1-based: rules are tried in this order, the first match wins. */
  rank: number;
  drag: { dragging: boolean; over: boolean; handleProps: ReturnType<ReturnType<typeof useReorder>["handleProps"]> };
  onUpdate: (r: Highlight) => void;
  onRemove: () => void;
}) {
  const error = highlightError(rule);
  const custom = !isPaletteColor(rule.color);
  const customInvalid = custom && !isValidColor(rule.color);
  const patternInvalid = rule.regex && error === "Invalid regular expression";
  const intensity = Number.isFinite(rule.intensity) ? rule.intensity : INTENSITY_DEFAULT;
  const shown = resolveHighlight(rule, theme);

  return (
    <div
      data-reorder-id={rule.id}
      className="flex flex-col gap-2 rounded-lg border border-[var(--c-border)] p-2.5"
      style={{
        opacity: drag.dragging ? 0.4 : 1,
        boxShadow: drag.over ? "0 0 0 2px var(--verm)" : "0 0 0 2px transparent",
        transition: "opacity .15s ease, box-shadow .15s ease",
      }}
    >
      <div className="flex items-center gap-2">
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
        <input
          type="text"
          value={rule.pattern}
          onChange={(e) => onUpdate({ ...rule, pattern: e.target.value })}
          placeholder={rule.regex ? "^(feat|fix)\\b" : rule.target === "labels" ? "Label name" : rule.target === "both" ? "Text in the title or a label" : "Text in the title"}
          aria-label="Pattern"
          aria-invalid={patternInvalid}
          spellCheck={false}
          className={`flex-1 min-w-0 font-mono ${inputCls}`}
          style={patternInvalid ? { borderColor: "var(--c-red)" } : undefined}
        />
        <select
          value={rule.target ?? "title"}
          onChange={(e) => onUpdate({ ...rule, target: e.target.value as HighlightTarget })}
          aria-label="Match on"
          title="Where the pattern is looked for"
          className={`shrink-0 ${inputCls}`}
        >
          <option value="title">Title</option>
          <option value="labels">Labels</option>
          <option value="both">Title or labels</option>
        </select>
        <button
          type="button"
          role="switch"
          aria-checked={rule.regex}
          onClick={() => onUpdate({ ...rule, regex: !rule.regex })}
          title={rule.regex ? "Regular expression (click for plain text)" : "Plain text (click for a regular expression)"}
          className="shrink-0 w-9 py-1.5 rounded border text-xs font-mono font-semibold transition-colors"
          style={{
            background: rule.regex ? "var(--sel)" : "var(--c-bg)",
            borderColor: rule.regex ? "var(--verm)" : "var(--c-border)",
            color: rule.regex ? "var(--c-text)" : "var(--c-text-muted)",
          }}
        >
          .*
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove highlight"
          className="shrink-0 text-[var(--c-text-muted)] hover:text-[var(--c-red)] transition-colors"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-[42px]">
        <div role="radiogroup" aria-label="Colour" className="flex items-center gap-1.5">
          {HIGHLIGHT_PALETTE.map((p) => {
            const active = rule.color === p.color;
            return (
              <button
                key={p.name}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={p.name}
                title={p.name}
                onClick={() => onUpdate({ ...rule, color: p.color })}
                className="size-5 rounded-full border transition-shadow"
                style={{
                  backgroundColor: p.swatch,
                  borderColor: active ? "var(--verm)" : "var(--c-border)",
                  boxShadow: active ? "0 0 0 1px var(--verm)" : "none",
                }}
              />
            );
          })}
        </div>
        <span aria-hidden="true" className="text-[var(--c-text-subtle)] text-xs">or</span>
        <div className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-5 shrink-0 rounded-full border border-[var(--c-border)]"
            style={{
              backgroundColor: "var(--c-bg)",
              backgroundImage: custom && !customInvalid ? `linear-gradient(${rule.color}, ${rule.color})` : undefined,
            }}
          />
          <input
            type="text"
            value={custom ? rule.color : ""}
            onChange={(e) => onUpdate({ ...rule, color: e.target.value })}
            placeholder="rgba(255, 200, 0, 0.2)"
            aria-label="Custom colour"
            aria-invalid={customInvalid}
            spellCheck={false}
            className={`w-52 font-mono text-xs ${inputCls}`}
            style={customInvalid ? { borderColor: "var(--c-red)" } : undefined}
          />
        </div>
        {error && <span className="text-xs text-[var(--c-red)]">{error}: this rule is ignored.</span>}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-[42px]">
        <div className="flex items-center gap-3">
        <span className="w-[72px] text-xs text-[var(--c-text-subtle)]">Background</span>
        <label className="flex items-center gap-2 text-xs text-[var(--c-text-muted)]">
          Faded
          <input
            type="range"
            min={INTENSITY_MIN}
            max={INTENSITY_MAX}
            step={10}
            value={intensity}
            onChange={(e) => onUpdate({ ...rule, intensity: Number(e.target.value) })}
            aria-label="Intensity"
            className="w-40"
            style={{ accentColor: "var(--verm)" }}
          />
          Bright
        </label>
        <span className="w-10 text-xs font-mono text-[var(--c-text-muted)]">{intensity}%</span>
        {intensity !== INTENSITY_DEFAULT && (
          <button
            type="button"
            onClick={() => onUpdate({ ...rule, intensity: INTENSITY_DEFAULT })}
            className="text-xs underline text-[var(--c-text-muted)] hover:text-[var(--c-text)]"
          >
            Reset
          </button>
        )}
        </div>

        <div className="flex items-center gap-3">
          <span className="w-[72px] text-xs text-[var(--c-text-subtle)]">Text</span>
          <label className="flex items-center gap-1.5 text-xs text-[var(--c-text-muted)]" title="Keeps the theme's text, and switches to black or white when it would not read on the colour">
            <input
              type="checkbox"
              checked={rule.textAuto}
              onChange={(e) => onUpdate({ ...rule, textAuto: e.target.checked })}
              style={{ accentColor: "var(--verm)" }}
            />
            Auto
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--c-text-muted)]" style={{ opacity: rule.textAuto ? 0.45 : 1 }}>
            Black
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Number.isFinite(rule.textTone) ? rule.textTone : 100}
              disabled={rule.textAuto}
              onChange={(e) => onUpdate({ ...rule, textTone: Number(e.target.value) })}
              aria-label="Text colour"
              className="w-32"
              style={{ accentColor: "var(--verm)" }}
            />
            White
          </label>
        </div>

        <span
          aria-hidden="true"
          className="truncate rounded border border-[var(--c-border)] px-2 py-1 text-xs"
          style={{
            width: 190,
            backgroundColor: "var(--c-bg)",
            backgroundImage: shown ? `linear-gradient(${shown.background}, ${shown.background})` : undefined,
            color: shown?.text ?? "var(--c-text)",
          }}
        >
          {rule.pattern.trim() || "Sample PR title"}
        </span>
      </div>
    </div>
  );
}

/** The highlight rules: an ordered list, the first rule matching a PR's title or labels colours its row. */
export function HighlightRules({
  highlights,
  themeId,
  onChange,
}: {
  highlights: Highlight[];
  themeId: string;
  onChange: (next: Highlight[]) => void;
}) {
  const reorder = useReorder((fromId, toId) => onChange(reorderById(highlights, fromId, toId)));
  const theme = themeColors(themeId);

  function add() {
    onChange([
      ...highlights,
      { id: generateId(), pattern: "", target: "title", regex: false, color: HIGHLIGHT_PALETTE[2].color, intensity: INTENSITY_DEFAULT, textAuto: true, textTone: 100 },
    ]);
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--c-text-muted)]">Highlights</h3>
        <button
          type="button"
          onClick={add}
          className="flex items-center gap-1 px-2 py-1 text-xs text-[var(--c-accent)] hover:bg-[var(--c-bg-inset)] rounded transition-colors"
        >
          <Plus size={12} />
          Add highlight
        </button>
      </div>
      <p className="mt-1 text-sm text-[var(--c-text-muted)]">
        Give the background of a PR row a colour when its title or one of its labels matches (your choice, per rule).
        Plain text matches anywhere in the text, ignoring case; the <code className="bg-[var(--c-bg-inset)] px-1 rounded">.*</code> switch turns the pattern into
        a regular expression.{highlights.length > 1 && " The first matching rule wins: drag them to reorder."}
      </p>

      {highlights.length === 0 ? (
        <p className="text-xs text-[var(--c-text-subtle)] py-6 text-center">
          No highlights yet. Click "Add highlight" to colour the PRs whose title says <i>WIP</i>, <i>hotfix</i>…
        </p>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          {highlights.map((rule, i) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              rank={i + 1}
              theme={theme}
              drag={{
                dragging: reorder.dragId === rule.id,
                over: reorder.overId === rule.id,
                handleProps: reorder.handleProps(rule.id, rule.pattern || `Highlight ${i + 1}`),
              }}
              onUpdate={(r) => onChange(highlights.map((h) => (h.id === rule.id ? r : h)))}
              onRemove={() => onChange(highlights.filter((h) => h.id !== rule.id))}
            />
          ))}
        </div>
      )}
      <ReorderGhost drag={reorder.ghost} />
    </div>
  );
}
