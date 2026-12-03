import { invoke } from "@tauri-apps/api/core";

/** Where the theme and the folded repositories/branches live.
 *
 *  The webview's localStorage belongs to one origin, so the installed app and `tauri dev` (own
 *  identifier, own webview profile) could never share it. In the desktop app the values are kept in
 *  a JSON file on the Rust side (`ui_state_*` commands, in the folder shared by every build) and
 *  mirrored here so reads stay synchronous: `loadUiState` must finish before anything reads them.
 *
 *  localStorage is still written as a copy: `index.html` reads the theme from it to paint the right
 *  background before any script has run. In a plain browser (`npm run demo`) it is all there is. */

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const cache = new Map<string, string>();
let loaded = false;

/** What an earlier version kept in localStorage only, to carry over to the shared file once. */
const LEGACY_KEYS = ["theme", "komitt.folded.repos", "komitt.folded.branches"];

function local(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function save(key: string, value: string | null): void {
  invoke("ui_state_set", { key, value }).catch((e) => console.error("Could not save", key, e));
}

export async function loadUiState(): Promise<void> {
  if (!inTauri) return;
  try {
    const stored = await invoke<Record<string, string>>("ui_state_load");
    for (const [key, value] of Object.entries(stored)) {
      cache.set(key, value);
      local(key, value);
    }
    loaded = true;
    // The installed app holds the preferences worth keeping; a dev build's own localStorage is test data.
    if (!import.meta.env.DEV) {
      for (const key of LEGACY_KEYS) {
        if (cache.has(key)) continue;
        try {
          const value = localStorage.getItem(key);
          if (value === null) continue;
          cache.set(key, value);
          save(key, value);
        } catch {
          /* nothing to carry over */
        }
      }
    }
  } catch (e) {
    // File unreadable: keep working from this webview's localStorage rather than failing to start.
    console.error("Could not load the shared UI state", e);
  }
}

export const uiStorage = {
  getItem(key: string): string | null {
    if (inTauri && loaded) return cache.get(key) ?? null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    local(key, value);
    if (!inTauri || !loaded || cache.get(key) === value) return;
    cache.set(key, value);
    save(key, value);
  },
  removeItem(key: string): void {
    local(key, null);
    if (!inTauri || !loaded || !cache.has(key)) return;
    cache.delete(key);
    save(key, null);
  },
};
