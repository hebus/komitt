import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from "react";

/** Pointer-based drag and drop for reordering a list or a grid of cards.
 *
 *  Not the HTML5 drag-and-drop API on purpose: in a Tauri window on Windows the webview hands
 *  drops to the shell (file drop) unless `dragDropEnabled` is turned off, and the native drag
 *  image can't be styled. Pointer events work everywhere and keep full control of the look.
 *
 *  Usage: give every reorderable element `data-reorder-id={id}`, spread `handleProps(id, label)`
 *  on whatever starts the drag (a grip, or a whole header: a plain click still goes through, the
 *  drag only starts after the pointer moved a few pixels), and render `<ReorderGhost>`. */

const THRESHOLD = 6; // px of movement before a press becomes a drag
const EDGE = 72; // px from the scroller's edge where auto-scroll kicks in
const MAX_SPEED = 18; // px per frame

export interface ReorderDrag {
  id: string;
  label: string;
  x: number;
  y: number;
  /** Element currently under the pointer (the drop target), if any. */
  overId: string | null;
}

interface Press {
  id: string;
  label: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  scroller: HTMLElement | null;
  /** Sideways scroller (a board of columns), if any. */
  hScroller: HTMLElement | null;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

function scrollParentX(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const overflowX = getComputedStyle(node).overflowX;
    if ((overflowX === "auto" || overflowX === "scroll") && node.scrollWidth > node.clientWidth) return node;
  }
  return null;
}

/** Scroll speed (px per frame, signed) for a pointer at `pos` within [start, end]: 0 away from the edges. */
function edgeSpeed(pos: number, start: number, end: number): number {
  if (pos < start + EDGE) return -MAX_SPEED * Math.min(1, (start + EDGE - pos) / EDGE);
  if (pos > end - EDGE) return MAX_SPEED * Math.min(1, (pos - (end - EDGE)) / EDGE);
  return 0;
}

/** undefined: nothing reorderable under the pointer (keep the previous target) · null: over the dragged one itself. */
function targetAt(x: number, y: number, dragId: string): string | null | undefined {
  for (const el of document.elementsFromPoint(x, y)) {
    const cell = (el as HTMLElement).closest<HTMLElement>("[data-reorder-id]");
    if (!cell) continue;
    const id = cell.dataset.reorderId!;
    return id === dragId ? null : id;
  }
  return undefined;
}

export function useReorder(onReorder: ((fromId: string, toId: string) => void) | undefined) {
  const [drag, setDrag] = useState<ReorderDrag | null>(null);
  const press = useRef<Press | null>(null);
  const swallowClick = useRef(false);
  const raf = useRef(0);
  const onReorderRef = useRef(onReorder);
  useEffect(() => {
    onReorderRef.current = onReorder;
  });

  const stopScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  };

  const end = useCallback(() => {
    stopScroll();
    press.current = null;
    setDrag(null);
  }, []);

  // Auto-scroll while the pointer rests near the top or bottom of the scrolling area.
  const tick = useCallback(() => {
    raf.current = 0;
    const p = press.current;
    if (!p?.active || (!p.scroller && !p.hScroller)) return;
    let dy = 0;
    let dx = 0;
    if (p.scroller) {
      const rect = p.scroller.getBoundingClientRect();
      dy = edgeSpeed(p.y, rect.top, rect.bottom);
    }
    if (p.hScroller) {
      const rect = p.hScroller.getBoundingClientRect();
      dx = edgeSpeed(p.x, rect.left, rect.right);
    }
    if (dy === 0 && dx === 0) return;
    if (dy !== 0) p.scroller!.scrollTop += dy;
    if (dx !== 0) p.hScroller!.scrollLeft += dx;
    // The content moved under a still pointer: the target may have changed.
    const over = targetAt(p.x, p.y, p.id);
    setDrag((d) => (d ? { ...d, overId: over === undefined ? d.overId : over } : d));
    raf.current = requestAnimationFrame(tick);
  }, []);

  // Escape cancels. Registered once and reading the live press, not tied to React state, so an
  // Escape pressed right after the drag started is not missed while the state is still committing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && press.current) end();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [end]);

  // The page can't select text or flip the cursor while dragging.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const { userSelect, cursor } = document.body.style;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.userSelect = userSelect;
      document.body.style.cursor = cursor;
    };
  }, [dragging]);

  useEffect(() => stopScroll, []);

  const handleProps = (id: string, label: string) => ({
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      if (e.button !== 0 || !onReorderRef.current) return;
      // Inputs and buttons inside the handle keep working (opt in with data-no-drag).
      if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
      press.current = {
        id,
        label,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        scroller: scrollParent(e.currentTarget),
        hScroller: scrollParentX(e.currentTarget),
      };
      // From the press on, not only once the drag starts: a quick flick can leave a small handle
      // (a 44px header, a grip) before its first move event is delivered, and would be lost.
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || e.pointerId !== p.pointerId) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!p.active) {
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < THRESHOLD) return;
        p.active = true;
      }
      const over = targetAt(e.clientX, e.clientY, p.id);
      setDrag((d) => ({
        id: p.id,
        label: p.label,
        x: e.clientX,
        y: e.clientY,
        overId: over === undefined ? (d?.overId ?? null) : over,
      }));
      if (!raf.current) raf.current = requestAnimationFrame(tick);
    },
    onPointerUp(e: ReactPointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || e.pointerId !== p.pointerId) return;
      if (p.active) {
        // The click that follows the release must not toggle/open whatever was grabbed.
        swallowClick.current = true;
        setTimeout(() => (swallowClick.current = false), 0);
        const over = targetAt(e.clientX, e.clientY, p.id);
        const overId = over === undefined ? drag?.overId : over;
        if (overId) onReorderRef.current?.(p.id, overId);
      }
      end();
    },
    onPointerCancel() {
      end();
    },
    onClickCapture(e: ReactMouseEvent<HTMLElement>) {
      if (swallowClick.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  });

  return {
    dragId: drag?.id ?? null,
    overId: drag?.overId ?? null,
    ghost: drag,
    handleProps,
  };
}
