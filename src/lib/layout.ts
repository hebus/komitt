import { useEffect, useState } from "react";
import { uiStorage } from "./uiState";

/** "board": the dashboard of columns, and a split view next to the open PR. "compact": the phone
 *  layout, one column at a time, the open PR in a sheet that slides up from the bottom. */
export type LayoutMode = "board" | "compact";

const STORAGE_KEY = "komitt.layout";
const FORCED_KEY = "komitt.layout.forced";

/** Below this window width the split view (list + detail side by side) has no room: in the board
 *  layout the open PR goes into the bottom sheet too, like in compact. */
export const SPLIT_MIN_WIDTH = 1000;

/** Unless the layout is forced, a window narrower than this switches to the compact layout... */
export const COMPACT_BELOW_WIDTH = 720;
/** ...and goes back to the board once it is this wide again (a margin, so a window resting right on
 *  the limit does not flip between the two). */
const COMPACT_BACK_AT_WIDTH = COMPACT_BELOW_WIDTH + 40;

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

/** Whether the window is small enough for the compact layout (with the margin described above). */
export function useCompactWindow(): boolean {
  const [compact, setCompact] = useState(() => window.innerWidth < COMPACT_BELOW_WIDTH);
  useEffect(() => {
    const onResize = () =>
      setCompact((was) => window.innerWidth < (was ? COMPACT_BACK_AT_WIDTH : COMPACT_BELOW_WIDTH));
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return compact;
}

/** What the user picked: the layout used when it is forced. "normal" is what versions before the
 *  rename stored; it means the board. */
export function loadLayoutMode(): LayoutMode {
  return uiStorage.getItem(STORAGE_KEY) === "compact" ? "compact" : "board";
}

export function saveLayoutMode(mode: LayoutMode): void {
  uiStorage.setItem(STORAGE_KEY, mode);
}

/** Forced: always the picked layout. Otherwise the window's width decides. Whoever had picked a
 *  layout before this setting existed keeps it forced, as it was. */
export function loadLayoutForced(): boolean {
  const stored = uiStorage.getItem(FORCED_KEY);
  if (stored !== null) return stored === "1";
  return uiStorage.getItem(STORAGE_KEY) !== null;
}

export function saveLayoutForced(forced: boolean): void {
  uiStorage.setItem(FORCED_KEY, forced ? "1" : "0");
}
