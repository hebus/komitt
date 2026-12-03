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

export const INTENSITY_MIN = 20;
export const INTENSITY_MAX = 300;
export const INTENSITY_DEFAULT = 100;

let canvas: CanvasRenderingContext2D | null | undefined;

/** Any CSS colour as [r, g, b, a], by letting the browser normalise it. `null` when it can't. */
function parseColor(color: string): [number, number, number, number] | null {
  if (canvas === undefined) {
    try {
      canvas = document.createElement("canvas").getContext("2d");
    } catch {
      canvas = null;
    }
  }
  if (!canvas) return null;
  canvas.fillStyle = "#000000";
  canvas.fillStyle = color;
  const v = String(canvas.fillStyle);
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16), 1];
  const rgba = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(v);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  return null;
}

/** The colour at `intensity` percent of its own opacity: below 100 fades it, above brightens it. */
export function withIntensity(color: string, intensity: number): string {
  const percent = Number.isFinite(intensity) ? Math.min(INTENSITY_MAX, Math.max(INTENSITY_MIN, intensity)) : INTENSITY_DEFAULT;
  const c = color.trim();
  if (percent === INTENSITY_DEFAULT) return c;
  const rgba = parseColor(c);
  if (rgba) {
    const alpha = Math.min(1, Math.max(0, (rgba[3] * percent) / 100));
    return `rgba(${rgba[0]}, ${rgba[1]}, ${rgba[2]}, ${Math.round(alpha * 1000) / 1000})`;
  }
  // A colour the browser won't break down: fading still works, brightening can't.
  return percent < INTENSITY_DEFAULT ? `color-mix(in srgb, ${c} ${percent}%, transparent)` : c;
}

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
    const color = withIntensity(rule.color, rule.intensity);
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
