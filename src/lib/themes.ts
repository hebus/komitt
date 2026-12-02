/** Theme registry.
 *
 *  A theme is a CSS class (`kb-<id>`) that defines the token set of
 *  `src/styles/tokens.css` (--bg, --side, --txt, --verm, --k-*-bg …).
 *  To add a theme: add a `.kb-<id>{…}` block with the same variables to a
 *  stylesheet imported by index.css, then register it here. Nothing else
 *  needs to change: the Settings > Appearance selector reads this list. */
export interface ThemeDef {
  id: string;
  label: string;
  /** Used for the browser's built-in controls (scrollbars, form fields). */
  scheme: "dark" | "light";
  /** Swatches for the Appearance preview: surface, text and accent. */
  preview: { bg: string; side: string; txt: string; accent: string };
}

export const THEMES: ThemeDef[] = [
  {
    id: "dark",
    label: "Dark",
    scheme: "dark",
    preview: { bg: "#0a0a0b", side: "#121214", txt: "#f4f4f5", accent: "#FF5A3C" },
  },
  {
    id: "light",
    label: "Light",
    scheme: "light",
    preview: { bg: "#f4f3ef", side: "#ffffff", txt: "#17171b", accent: "#D93A1E" },
  },
];

export const DEFAULT_THEME_ID = "dark";
const STORAGE_KEY = "theme";

export function isThemeId(id: string | null | undefined): id is string {
  return !!id && THEMES.some((t) => t.id === id);
}

export function loadThemeId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isThemeId(stored) ? stored : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

/** Puts the theme class on <html> (so <body> and portals follow it too). */
export function applyTheme(id: string): void {
  const root = document.documentElement;
  for (const t of THEMES) root.classList.remove(`kb-${t.id}`);
  root.classList.add(`kb-${isThemeId(id) ? id : DEFAULT_THEME_ID}`);
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* storage unavailable: the theme just won't persist */
  }
}
