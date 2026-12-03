import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { Highlight } from "../types";
import { compileHighlights, highlightFor, themeColors } from "../lib/highlight";
import type { CompiledHighlight, HighlightStyle } from "../lib/highlight";

const HighlightContext = createContext<CompiledHighlight[]>([]);

/** Compiles the highlight rules once and makes them available to every PR row below. */
export function HighlightProvider({
  highlights,
  themeId,
  children,
}: {
  highlights: Highlight[];
  /** The text colour is picked for contrast on the theme's surface, so a theme change recompiles. */
  themeId: string;
  children: ReactNode;
}) {
  const compiled = useMemo(() => compileHighlights(highlights, themeColors(themeId)), [highlights, themeId]);
  return <HighlightContext.Provider value={compiled}>{children}</HighlightContext.Provider>;
}

/** The background (and text colour) for a PR title's row, or `null` when no rule matches. */
export function useHighlight(title: string): HighlightStyle | null {
  return highlightFor(useContext(HighlightContext), title);
}
