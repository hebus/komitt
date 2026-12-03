# Komitt

> Desktop app to monitor GitHub Pull Requests and GitLab Merge Requests in real-time — built with Tauri 2 + React 19.

![Platform](https://img.shields.io/badge/platform-Windows-blue)
![GitHub](https://img.shields.io/badge/GitHub-supported-181717?logo=github&logoColor=white)
![GitLab](https://img.shields.io/badge/GitLab-supported-fc6d26?logo=gitlab&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-purple)
![React](https://img.shields.io/badge/React-19-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6)
![Rust](https://img.shields.io/badge/Rust-stable-orange)

---

## What it does

Keep an eye on all your open PRs across multiple repositories without ever leaving your desktop. Komitt polls GitHub (or GitHub Enterprise) **and GitLab** on a configurable interval and gives you:

- Instant visibility on every open PR — draft, pending review, approved, changes requested
- In-app notifications when a new PR is opened or merged
- A toast history panel so you never miss an event, even when the window is hidden
- Light/dark theme

---

## Features

| Feature | Details |
|---------|---------|
| **Multi-source** | GitHub and GitLab side by side — one token per source, provider picked per repo |
| **Multi-repo monitoring** | Track as many repositories as you want, grouped by repo |
| **Real-time polling** | Configurable interval (default: 60s), powered by TanStack Query |
| **Review status badges** | APPROVED / CHANGES REQUESTED / PENDING REVIEW at a glance |
| **Pipeline jobs** | Replay a single finished job from the PR detail (GitLab job retry, GitHub Actions job re-run) |
| **Highlights** | Colour the background of the PRs whose title matches a text or a regex (Settings → Highlights), first matching rule wins |
| **In-app notifications** | Slide-in toasts with a progress bar when a PR is opened or merged |
| **Notification history** | Bell icon with unread badge, full history panel with mark-as-read |
| **GitHub Enterprise** | Fully supports GHES — just set your instance URL in settings |
| **github.com** | Separate token, fixed URL; API served from `api.github.com` |
| **GitLab** | Self-hosted or gitlab.com; MR numbers shown as `!123`, approvals and « changes requested » included |
| **Persistent config** | Tokens, repos, interval stored in `%APPDATA%` via `tauri-plugin-store` |
| **Skeleton loading** | Animated placeholders on first fetch, silent background refresh afterwards |
| **Light / dark theme** | One-click toggle, preference stored in localStorage |

---

## Tech stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript |
| Build | Vite 7 |
| Styles | Tailwind CSS 4 + CSS custom properties |
| Data fetching | TanStack React Query 5 |
| Desktop shell | Tauri 2 (Rust) |
| HTTP (Rust) | reqwest 0.12 + tokio |
| Config persistence | tauri-plugin-store |
| Notifications | tauri-plugin-notification |
| Link opening | tauri-plugin-opener |
| Windows registry | winreg 0.52 (AUMID registration) |

---

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 18+
- [Rust toolchain](https://rustup.rs) (stable)
- WebView2 runtime — already present on Windows 10 21H2+ / Windows 11

### Install dependencies

```bash
npm install
```

### Run in development

```bash
npm run tauri dev
```

Hot-reload is active for the frontend. Rust code rebuilds automatically when modified.

`npm run tauri dev` always runs **Komitt Dev**: `src-tauri/tauri.dev.conf.json` gives it its own identifier
(`com.komitt.app.dev`), the title "Komitt Dev" and an icon where the comet and the background trade colours
(`src/assets/logo/komitt-dev-app-icon.svg`, the title bar draws the same mark). It runs next to the installed
app and can't be mistaken for it.

The dev build and the installed app **share the same settings**: tokens, repositories and their order live in
`config.json`, and the theme and folded cards in `ui-state.json`, both in the installed app's data folder
(`com.komitt.app`, see `src-tauri/src/commands/shared.rs`). Run both at once and each only sees the other's
changes after a restart, so change settings in one of them at a time.

To see the UI in a plain browser with made-up data (screenshots, design work), use `npm run demo`.

### Build for production

```bash
npm run tauri build
```

Outputs a Windows installer in `src-tauri/target/release/bundle/`.

---

## Configuration

On first launch, open **Settings** (gear icon, top right) and fill in:

| Field | Description |
|-------|-------------|
| **GitHub URL / Token** | Your GitHub instance (default: `https://github.sinequa.com`) + a PAT with `repo` scope |
| **GitHub.com Token** | A PAT with `repo` scope for github.com (the URL is fixed) |
| **GitLab URL / Token** | Your GitLab instance (default: `https://gitlab.chapsvision.in`) + a PAT with `api` scope (`read_api` is enough to look, but approving, merging and retrying need `api`) |
| **Refresh interval** | Polling interval in seconds (default: 60) |
| **Repositories** | One row per repo: a GitHub / GitHub.com / GitLab switch, then `owner/repo` |

Only the source you actually use needs a token — a missing one only affects its own repo groups.

For a GitLab repo, the first field holds the **full namespace**, so `https://gitlab.chapsvision.in/sinequa/rnd/my-repo` is entered as `sinequa/rnd` + `my-repo` (the namespace is pre-filled when you flip the switch).

Config is persisted in `%APPDATA%\com.komitt.app\config.json`.

> **GitHub Enterprise:** the app auto-derives API endpoints from the base URL — no extra config needed.

---

## APIs

One **GraphQL** call per repository fetches the 50 most recently updated open PRs/MRs, including review decisions and approvers. A second lightweight call happens only when a PR/MR disappears from the open list, to distinguish a merge from a simple close.

```
GitHub  list   →  {githubUrl}/api/graphql
        merged →  {githubUrl}/api/v3/repos/{owner}/{repo}/pulls/{number}
        (github.com: https://api.github.com/graphql and /repos/{owner}/{repo}/pulls/{number})

GitLab  list   →  {gitlabUrl}/api/graphql
        merged →  {gitlabUrl}/api/graphql
```

Both use `Authorization: Bearer <token>`. GitLab merge requests are mapped onto the same internal model as GitHub pull requests, so the whole UI is source-agnostic.

---

## Project structure

```
komitt/
├── src/                    # React / TypeScript frontend
│   ├── components/         # UI components (PRCard, FilterBar, Settings…)
│   ├── hooks/              # useConfig, usePRData, useToast, useNotifications
│   ├── types/              # Shared TypeScript types + helpers
│   └── App.tsx             # Root — layout, state orchestration, theme
└── src-tauri/              # Rust backend
    ├── src/
    │   ├── lib.rs          # Tauri init, AUMID registration
    │   ├── commands/       # get_config, save_config, fetch_repo_prs, check_pr_merged
    │   └── providers/      # One module per source: common, github, gitlab
    ├── capabilities/       # Tauri permission manifest
    └── tauri.conf.json     # App config (name, window size, bundle)
```

Full architecture details in [ARCHITECTURE.md](./guides/ARCHITECTURE.md).

---

## Auto-update & releases

Installed apps check GitHub Releases at startup and every 6 hours, and show a banner with an **Install and restart** button when a newer version exists. Nothing is installed without a click.

Releases are automated with [release-please](https://github.com/googleapis/release-please). Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`…) and merge into `develop` as usual:

1. A **release PR** ("chore(release): X.Y.Z") is opened and kept up to date. It bumps the version everywhere (`package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock` — the lockfile is synced by a separate `sync-lockfile` job) and writes `CHANGELOG.md`. Merge feature PRs with **squash** so each change appears once in the changelog. `fix:` → patch, `feat:` → patch while the version is 0.x, `feat!:` / `BREAKING CHANGE` → minor.
2. **Merge that PR** to release: release-please tags the commit and creates the GitHub release, then the same `Release` workflow builds Windows, macOS (Apple Silicon + Intel) and Linux, signs the updater artifacts and uploads them with `latest.json`.

It needs the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and the repo setting *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*. The installers are not code-signed, so Windows SmartScreen / macOS Gatekeeper warn on first install.

## Windows notification setup

Windows Toast Notifications require the app to be registered in the registry with an **AppUserModelId (AUMID)**. The app handles this automatically at startup — no admin rights needed (written to `HKCU`):

```
HKCU\SOFTWARE\Classes\AppUserModelId\com.komitt.app
  DisplayName = "Komitt"
```

This makes the app appear in **Windows → Settings → Notifications** so you can manage its notification preferences.

---

## License

MIT
