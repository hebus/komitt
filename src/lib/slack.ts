import type { Provider, PullRequest } from "../types";

/** A PR/MR picked by the user, with the context needed to format it. */
export interface SelectedPR {
  pr: PullRequest;
  provider: Provider;
  /** Display name of the repository (label or owner/name). */
  repo: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Rich-text version for the clipboard: a list of links only, clickable once
 *  pasted in Slack's composer. */
export function formatClipboardHtml(items: SelectedPR[]): string {
  const lis = items.map(({ pr }) => {
    const url = escapeHtml(pr.url);
    return `<li><a href="${url}">${url}</a></li>`;
  });
  return `<ul>${lis.join("")}</ul>`;
}

/** Plain-text fallback for the clipboard (apps that ignore text/html). */
export function formatClipboardText(items: SelectedPR[]): string {
  return items.map(({ pr }) => `• ${pr.url}`).join("\n");
}
