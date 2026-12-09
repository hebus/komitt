import type { CSSProperties } from "react";
import type { Highlight } from "../types";
import { THEMES } from "./themes";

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

/** What a matching rule does to a row: its background and, when it changes it, its text colour. */
export interface HighlightStyle {
  background: string;
  /** `null`: keep the theme's own text colours. */
  text: string | null;
}

/** What a rule can match against: a PR's title and the names of its labels. */
export interface HighlightSubject {
  title: string;
  labels?: { name: string }[];
}

export interface CompiledHighlight {
  style: HighlightStyle;
  matches: (subject: HighlightSubject) => boolean;
}

/** The surface a row sits on and the text colour on it, in the given theme. */
export interface ThemeColors {
  surface: string;
  text: string;
}

export function themeColors(themeId: string): ThemeColors {
  const t = THEMES.find((x) => x.id === themeId) ?? THEMES[0];
  return { surface: t.preview.side, text: t.preview.txt };
}

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio, 1 (none) to 21 (black on white). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Below this the theme's text is swapped for black or white (WCAG AA for normal text). */
export const MIN_CONTRAST = 4.5;

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const rgbCss = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

/** The text colour for a row with this background in this theme; `null` keeps the theme's own. */
export function highlightText(
  rule: Pick<Highlight, "textAuto" | "textTone">,
  background: string,
  theme: ThemeColors,
): string | null {
  if (!rule.textAuto) {
    const tone = Number.isFinite(rule.textTone) ? Math.min(100, Math.max(0, rule.textTone)) : 100;
    const level = Math.round((tone / 100) * 255);
    return rgbCss([level, level, level]);
  }
  const bg = parseColor(background);
  if (!bg) return null;
  // The translucent tint lies over the surface of the row: that is what the text is read on.
  const surface = hexToRgb(theme.surface);
  const a = bg[3];
  const under: Rgb = [0, 1, 2].map((i) => Math.round(bg[i] * a + surface[i] * (1 - a))) as Rgb;
  const own = hexToRgb(theme.text);
  if (contrastRatio(own, under) >= MIN_CONTRAST) return null;
  return contrastRatio(BLACK, under) >= contrastRatio(WHITE, under) ? rgbCss(BLACK) : rgbCss(WHITE);
}

/** Background and text colour a rule gives its rows; `null` when its colour is not usable. */
export function resolveHighlight(rule: Highlight, theme: ThemeColors): HighlightStyle | null {
  if (!isValidColor(rule.color)) return null;
  const background = withIntensity(rule.color, rule.intensity);
  return { background, text: highlightText(rule, background, theme) };
}

/** CSS variables that recolour the text of a row: the theme's text tokens, rebased on `text`. */
export function textVars(text: string): CSSProperties {
  return {
    "--txt": text,
    "--sub": `color-mix(in srgb, ${text} 72%, transparent)`,
    "--sub2": `color-mix(in srgb, ${text} 82%, transparent)`,
    "--draft": `color-mix(in srgb, ${text} 62%, transparent)`,
  } as CSSProperties;
}

/** Compiles the rules once. Incomplete or invalid ones are skipped, never thrown. */
export function compileHighlights(rules: Highlight[], theme: ThemeColors): CompiledHighlight[] {
  const compiled: CompiledHighlight[] = [];
  for (const rule of rules) {
    if (rule.pattern.trim() === "" || highlightError(rule)) continue;
    const style = resolveHighlight(rule, theme);
    if (!style) continue;
    let test: (text: string) => boolean;
    if (rule.regex) {
      const re = toRegExp(rule.pattern);
      if (!re) continue;
      test = (text) => re.test(text);
    } else {
      const needle = rule.pattern.trim().toLowerCase();
      test = (text) => text.toLowerCase().includes(needle);
    }
    const target = rule.target ?? "title";
    const onTitle = target === "title" || target === "both";
    const onLabels = target === "labels" || target === "both";
    compiled.push({
      style,
      matches: ({ title, labels }) =>
        (onTitle && test(title)) || (onLabels && (labels ?? []).some((l) => test(l.name))),
    });
  }
  return compiled;
}

/** The style of the first rule matching the title or labels, if any. */
export function highlightFor(compiled: CompiledHighlight[], subject: HighlightSubject): HighlightStyle | null {
  for (const rule of compiled) if (rule.matches(subject)) return rule.style;
  return null;
}
