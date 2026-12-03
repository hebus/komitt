import { useEffect, useState } from "react";
import { uiStorage } from "./uiState";

/** "normal": the dashboard of columns, and a split view next to the open PR. "compact": the phone
 *  layout, one column at a time, the open PR in a sheet that slides up from the bottom. */
export type LayoutMode = "normal" | "compact";

const STORAGE_KEY = "komitt.layout";

/** Below this window width the split view (list + detail side by side) has no room: in normal
 *  layout the open PR goes into the bottom sheet too, like in compact. */
export const SPLIT_MIN_WIDTH = 1000;

/** Whether the window is narrower than the split view needs. */
export function useNarrowWindow(): boolean {
  const query = `(max-width: ${SPLIT_MIN_WIDTH - 1}px)`;
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return narrow;
}

export function loadLayoutMode(): LayoutMode {
  return uiStorage.getItem(STORAGE_KEY) === "compact" ? "compact" : "normal";
}

export function saveLayoutMode(mode: LayoutMode): void {
  uiStorage.setItem(STORAGE_KEY, mode);
}
