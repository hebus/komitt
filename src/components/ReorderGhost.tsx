import { GripVertical } from "lucide-react";
import type { ReorderDrag } from "../hooks/useReorder";

/** The label that follows the pointer while a card or a row is being dragged. */
export function ReorderGhost({ drag }: { drag: ReorderDrag | null }) {
  if (!drag) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: drag.x + 14,
        top: drag.y + 14,
        zIndex: 1000,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        gap: 8,
        maxWidth: 280,
        padding: "8px 14px 8px 10px",
        borderRadius: 10,
        border: "1px solid var(--verm)",
        background: "var(--raised)",
        color: "var(--txt)",
        fontSize: 14,
        fontWeight: 600,
        boxShadow: "0 12px 32px -8px rgba(0,0,0,.55)",
      }}
    >
      <GripVertical size={14} style={{ color: "var(--verm)", flex: "none" }} />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{drag.label}</span>
    </div>
  );
}
