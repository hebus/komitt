# Komitt redesign: what disappeared, what to realign

The Claude Design handoff replaced the whole shell of the app (title bar, sidebar, content view).
Everything below existed before the redesign and is **not in the new design**. It was removed from
the screen on purpose so the design could be applied strictly; each item says where the code is now
so it can be put back in the new language.

## Removed from the UI

| Before | Now | Code |
|---|---|---|
| Header: logo + "PR Dashboard" + pending/approved counters | Title bar with logo + "Komitt"; counters became the tab badges | `TitleBar.tsx` |
| Header: global refresh | Refresh button at the end of the sidebar tab row, and in the content header | `Sidebar.tsx`, `DetailView.tsx` |
| Header: dark/light toggle | Settings > Appearance (theme registry, see below) | `lib/themes.ts`, `Settings.tsx` |
| Header: **Notifications bell + history panel** | Gone. PR events still raise toasts (bottom right) and are still stored in memory by `useNotifications`, but nothing displays the history | `NotificationPanel.tsx` (unmounted), `hooks/useNotifications.ts` |
| Header: **Quit button** (`quit_app`) | Gone. The window Close button closes the app. The `quit_app` command is still registered | `src-tauri/src/lib.rs` |
| **Update banner** (check, download, install, restart) | Gone: users are no longer prompted to update. The updater plugin is still configured | `UpdateBanner.tsx`, `hooks/useUpdater.ts` (both unmounted) |
| **Multi-select + "Copy for Slack"** (checkbox on each card, selection bar) | Gone | `SelectionBar.tsx`, `hooks/useSelection.ts`, `lib/slack.ts` (unmounted, still compile) |
| Filter bar: search, status chips, stat tiles | Search row + tabs with badges in the sidebar | `Sidebar.tsx` |
| Cards: click opens the PR in the browser | Click selects; "Open in GitHub / GitLab" is a header button | `DetailView.tsx` |
| Cards: copy source branch button | Gone (the branch is shown in the content view, not copyable) | n/a |
| Cards: copy URL button | "Copy link" in the content header | `DetailView.tsx` |
| **Upmerge** badge and indigo card tint | Gone. `isUpmerge()` is still in `types/index.ts` | `types/index.ts` |
| Cards: "Approved by" avatar stack, partial-approval tint | Reviewers list in the content view | `DetailView.tsx` |
| Cards: draft shown at 50% opacity | Draft title is greyed (`--draft`) and gets a Draft chip | `Sidebar.tsx` |
| Repo header: open-on-provider button, per-repo refresh | Gone (global refresh only) | n/a |
| Repo header: provider icon colours, "N approved", "No open PRs" | Repo row shows "N pending", last update, and the status bar | `Sidebar.tsx` |
| Branch badges coloured differently for develop / release / other | One colour for every branch (`--purple`) | `Sidebar.tsx` |
| Skeleton cards while loading | Komitt loader | `Logo.tsx` |
| Footer-less layout (no user identity) | Footer shows the signed-in user of the first configured source (`fetch_viewer`) | `Sidebar.tsx`, `hooks/useViewer.ts` |
| Old GitHub-style `--c-*` palette | Komitt tokens. `--c-*` is kept as a thin alias layer in `index.css` so Settings and toasts still render | `index.css` |

Deleted (recoverable from git history): `RepoGroup.tsx`, `PRCard.tsx`, `FilterBar.tsx`.

## Behaviour changes worth knowing

- **Two layouts (second handoff):** the app opens on a **wide list** (grid of 440px repository
  cards on `--bg`, search + tabs stacked and centred, refresh in the window's top right corner,
  nothing selected). Opening a row switches to the **split view** (flat 440px sidebar + content
  view with a back arrow). No item is auto-selected on startup any more. If the open item
  disappears, the app moves to the next one on its branch, or back to the wide list.
- **Refresh in the split view** sits in the search row (as asked), not at the end of the tab row as
  the handoff draws it. The sidebar grows past 440px when the tabs need more room.

- **Pending** now means "not a draft and waiting for review" (it used to include drafts).
- A merge needs a second click ("Confirm merge?"): the design's Undo toast is not possible on a real
  merge, so no action shows an Undo button.
- GitHub "Rebase" is the **Update branch** endpoint; the button says "Update branch" on GitHub items.
- The window has no native frame (`decorations: false`); drag/min/max/close are wired to the Tauri window API.

## Rename

`productName` is now **Komitt** and the bundle identifier is **com.komitt.app**. Consequences:

- Existing installs will not auto-update into the new app (different identifier): install Komitt
  next to the old app. On its first launch Komitt **imports the settings** (tokens, repositories,
  refresh interval) from `%APPDATA%\com.sinequa.prdashboard\config.json`, read-only; the old file
  is left untouched. The import only runs while Komitt has no config of its own.
- Release assets are now named `Komitt_*`; `scripts/add_updater_format.py` was updated to match.
- Everything named `pr-dashboard` is now `komitt`: the npm package, the Cargo package and lib
  (`komitt_lib`), the GitHub repo (`hebus/komitt`) and therefore the updater endpoint. Note for
  release-please: its component is derived from the npm package name, so the release PR branch
  becomes `release-please--branches--develop--components--komitt`; an already open release PR
  under the old name will not be updated and should be closed.
- The Tauri window title, Windows AUMID and HTTP user agent are Komitt.

## Themes

`src/lib/themes.ts` is the theme registry. A theme is a `.kb-<id>` class defining the same
variables as `src/styles/tokens.css`. To bring in the Tracket themes: add a `.kb-<id>{…}` block
for each, register it in `THEMES`; the Settings > Appearance selector picks it up.

## Known gaps from the handoff

- The square app icon was not in the handoff: it was built from the real logo shapes on the dark
  surface (`src/assets/logo/komitt-app-icon.svg`) and the whole set under `src-tauri/icons` was
  generated from it. Regenerate with `npx tauri icon src/assets/logo/komitt-app-icon.svg`, then
  delete the `android/`, `ios/` and `64x64.png` extras it adds. Replace the SVG when the designer
  delivers the final icon. The favicon (`public/icon.svg`) uses the same file.
- Light theme was reviewed less than dark in the design.
- No logo-with-wordmark asset.
