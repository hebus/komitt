import { useCallback, useState } from "react";
import { uiStorage } from "../lib/uiState";

/** A set of on/off flags kept in the UI state (see lib/uiState.ts: shared between the installed app
 *  and the dev build), for small view preferences such as which cards are folded. Only the `true`
 *  entries are stored, so ids of removed repositories do not pile up as `false`. Storage can be
 *  missing or full: the flags then simply work for the session. */
export function useStoredFlags(storageKey: string): [Record<string, boolean>, (key: string) => void] {
  const [flags, setFlags] = useState<Record<string, boolean>>(() => {
    try {
      const raw = uiStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === "object") {
        return Object.fromEntries(Object.entries(parsed).filter(([, v]) => v === true));
      }
    } catch {
      /* unreadable: start empty */
    }
    return {};
  });

  const toggle = useCallback(
    (key: string) => {
      setFlags((prev) => {
        const next = { ...prev };
        if (next[key]) delete next[key];
        else next[key] = true;
        uiStorage.setItem(storageKey, JSON.stringify(next));
        return next;
      });
    },
    [storageKey],
  );

  return [flags, toggle];
}
