import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { Highlight } from "../types";
import { compileHighlights, highlightFor } from "../lib/highlight";
import type { CompiledHighlight } from "../lib/highlight";

const HighlightContext = createContext<CompiledHighlight[]>([]);

/** Compiles the highlight rules once and makes them available to every PR row below. */
export function HighlightProvider({ highlights, children }: { highlights: Highlight[]; children: ReactNode }) {
  const compiled = useMemo(() => compileHighlights(highlights), [highlights]);
  return <HighlightContext.Provider value={compiled}>{children}</HighlightContext.Provider>;
}

/** The row background for a PR title, or `null` when no rule matches. */
export function useHighlight(title: string): string | null {
  return highlightFor(useContext(HighlightContext), title);
}
