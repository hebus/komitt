import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

const DURATION = 280; // ms, keep in step with the transitions below

/** A bottom sheet, like a mobile drawer: a dimmed backdrop and a panel that slides up from the
 *  bottom edge. Covers the area under the title bar. Tap the backdrop, press Escape or drag the
 *  handle down to close. The last content stays rendered while the sheet slides out. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [dragY, setDragY] = useState<number | null>(null);
  const last = useRef(children);
  const drag = useRef<{ startY: number; pointerId: number } | null>(null);
  if (open) last.current = children;

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames: the panel must be painted off-screen once for the slide-in to animate.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), DURATION);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // A modal on top (Settings) takes Escape for itself.
      if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const dragging = dragY !== null;
  const offset = shown ? (dragY ?? 0) : 0;

  return (
    <div style={{ position: "absolute", inset: "40px 0 0 0", zIndex: 40, overflow: "hidden", pointerEvents: shown ? "auto" : "none" }}>
      <div
        onClick={onClose}
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(0,0,0,.55)",
          opacity: shown ? 1 : 0,
          transition: `opacity ${DURATION}ms ease`,
        }}
      />
      <div
        role="dialog"
        aria-label="Details"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "92%",
          display: "flex",
          flexDirection: "column",
          background: "var(--bg)",
          borderTop: "1px solid var(--line)",
          borderRadius: "16px 16px 0 0",
          boxShadow: "0 -12px 40px -8px rgba(0,0,0,.5)",
          overflow: "hidden",
          transform: shown ? `translateY(${offset}px)` : "translateY(100%)",
          transition: dragging ? "none" : `transform ${DURATION}ms cubic-bezier(.32,.72,0,1)`,
        }}
      >
        {/* Grab handle: drag it down to dismiss. */}
        <div
          aria-hidden="true"
          onPointerDown={(e) => {
            drag.current = { startY: e.clientY, pointerId: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragY(0);
          }}
          onPointerMove={(e) => {
            if (!drag.current || e.pointerId !== drag.current.pointerId) return;
            setDragY(Math.max(0, e.clientY - drag.current.startY));
          }}
          onPointerUp={(e) => {
            if (!drag.current || e.pointerId !== drag.current.pointerId) return;
            const moved = e.clientY - drag.current.startY;
            drag.current = null;
            setDragY(null);
            if (moved > 90) onClose();
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDragY(null);
          }}
          style={{ flex: "none", display: "flex", justifyContent: "center", padding: "10px 0 6px", cursor: "grab", touchAction: "none" }}
        >
          <span style={{ width: 40, height: 4, borderRadius: 2, background: "var(--bd)" }} />
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex" }}>{last.current}</div>
      </div>
    </div>
  );
}
