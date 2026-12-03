import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { providerLabel } from "../types";
import { prKey } from "../lib/pr";
import type { Item } from "../lib/pr";

/** The PR / MR number as a link: it opens the page on the provider's website.
 *
 *  A `span` with `role="link"` rather than an `<a>`: in the sidebar it sits inside the row's
 *  button, where a real link or button can't nest. `focusable` is for the places where nothing
 *  around it is already a keyboard target. */
export function PrNumberLink({
  item,
  style,
  className,
  focusable = false,
  hoverColor,
}: {
  item: Item;
  style?: CSSProperties;
  className?: string;
  focusable?: boolean;
  /** Colour on hover; the text colour of the theme by default. */
  hoverColor?: string;
}) {
  const open = () => {
    void invoke("open_url", { url: item.pr.url }).catch(() => {});
  };

  function onClick(e: MouseEvent) {
    // Not the row's own click: this opens the website, it doesn't select the PR.
    e.stopPropagation();
    open();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    open();
  }

  return (
    <span
      role="link"
      className={className ? `kb-prlink ${className}` : "kb-prlink"}
      tabIndex={focusable ? 0 : -1}
      title={`Open in ${providerLabel(item.repo.provider)}`}
      onClick={onClick}
      onKeyDown={onKeyDown}
      style={{ ...style, ...(hoverColor ? ({ "--prlink-hover": hoverColor } as CSSProperties) : null) }}
    >
      {prKey(item)}
    </span>
  );
}
