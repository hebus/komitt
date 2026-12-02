import { flushSync } from "react-dom";

type DocWithTransitions = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<unknown> };
};

/** Which animation is playing; the stylesheet keys its timings on `<html data-vt="…">`. */
export type TransitionKind = "layout" | "tab";

/** Runs a state change as an animated view transition: elements that carry the same
 *  `view-transition-name` before and after (see Sidebar.tsx / DetailView.tsx) morph from one
 *  place to the other, the rest cross-fades. Where the API is missing (older webviews) or the
 *  user asked for reduced motion, the change simply applies at once. */
export function withTransition(update: () => void, kind: TransitionKind = "layout"): void {
  const doc = document as DocWithTransitions;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced) {
    update();
    return;
  }
  // flushSync: the browser snapshots the "after" state as soon as this callback returns,
  // so React must have committed the new DOM by then.
  const root = document.documentElement;
  root.dataset.vt = kind;
  const transition = doc.startViewTransition(() => {
    flushSync(update);
  });
  const clear = () => {
    if (root.dataset.vt === kind) delete root.dataset.vt;
  };
  transition.finished.then(clear, clear);
}
