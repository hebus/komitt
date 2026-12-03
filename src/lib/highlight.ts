import type { Highlight } from "../types";

/** Presets for the colour of a highlight: translucent, so they read on the dark and the light theme. */
export const HIGHLIGHT_PALETTE: { name: string; color: string; swatch: string }[] = (
  [
    ["Red", "239, 68, 68", 0.16],
    ["Orange", "249, 115, 22", 0.16],
    ["Yellow", "234, 179, 8", 0.16],
    ["Green", "34, 197, 94", 0.16],
    ["Teal", "20, 184, 166", 0.16],
    ["Blue", "59, 130, 246", 0.18],
    ["Purple", "168, 85, 247", 0.18],
    ["Pink", "236, 72, 153", 0.16],
  ] as const
).map(([name, rgb, alpha]) => ({ name, color: `rgba(${rgb}, ${alpha})`, swatch: `rgb(${rgb})` }));

export function isPaletteColor(color: string): boolean {
  return HIGHLIGHT_PALETTE.some((p) => p.color === color);
}

/** Whether the browser accepts `value` as a CSS colour (rgba(), #hex, a name, hsl()…). */
export function isValidColor(value: string): boolean {
  const v = value.trim();
  if (v === "") return false;
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" ? CSS.supports("color", v) : true;
}

function toRegExp(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "i");
  } catch {
    return null;
  }
}

/** What is wrong with a rule, for the Settings form; `null` when it is usable. */
export function highlightError(rule: Pick<Highlight, "pattern" | "regex" | "color">): string | null {
  if (rule.regex && rule.pattern.trim() !== "" && !toRegExp(rule.pattern)) return "Invalid regular expression";
  if (!isValidColor(rule.color)) return "Invalid colour";
  return null;
}

export interface CompiledHighlight {
  color: string;
  matches: (title: string) => boolean;
}

/** Compiles the rules once. Incomplete or invalid ones are skipped, never thrown. */
export function compileHighlights(rules: Highlight[]): CompiledHighlight[] {
  const compiled: CompiledHighlight[] = [];
  for (const rule of rules) {
    if (rule.pattern.trim() === "" || highlightError(rule)) continue;
    const color = rule.color.trim();
    if (rule.regex) {
      const re = toRegExp(rule.pattern);
      if (re) compiled.push({ color, matches: (title) => re.test(title) });
    } else {
      const needle = rule.pattern.trim().toLowerCase();
      compiled.push({ color, matches: (title) => title.toLowerCase().includes(needle) });
    }
  }
  return compiled;
}

/** The colour of the first rule matching the title, if any. */
export function highlightFor(compiled: CompiledHighlight[], title: string): string | null {
  for (const rule of compiled) if (rule.matches(title)) return rule.color;
  return null;
}
