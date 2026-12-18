# Changelog

## [0.2.11](https://github.com/hebus/komitt/compare/v0.2.10...v0.2.11) (2026-12-18)


### Features

* **ui:** highlight branch groups and make search/filters responsive ([3997000](https://github.com/hebus/komitt/commit/3997000b0fbd4d5a98fd03883e609d112773a425))

## [0.2.10](https://github.com/hebus/komitt/compare/v0.2.9...v0.2.10) (2026-12-11)


### Bug Fixes

* **ui:** always show the approval badge on approved PR/MR cards ([b2fc6c5](https://github.com/hebus/komitt/commit/b2fc6c5ef59213c349889dcbcce1666062a428e4))

## [0.2.9](https://github.com/hebus/komitt/compare/v0.2.8...v0.2.9) (2026-12-11)


### Features

* **ui:** show an approval badge on PR/MR cards ([d9ac4d1](https://github.com/hebus/komitt/commit/d9ac4d148ff3c97adecda3da3a669feb9a8fa119))

## [0.2.8](https://github.com/hebus/komitt/compare/v0.2.7...v0.2.8) (2026-12-09)


### Features

* **ui:** match highlight rules on PR/MR labels ([9d5142e](https://github.com/hebus/komitt/commit/9d5142eb14b6185c35e9a6820f3f63b8941b8790))

## [0.2.7](https://github.com/hebus/komitt/compare/v0.2.6...v0.2.7) (2026-12-08)


### Bug Fixes

* **ui:** copy only PR/MR links for Slack ([08830ce](https://github.com/hebus/komitt/commit/08830cede55a7c3c64e179e5c23b926b73dacb99))

## [0.2.6](https://github.com/hebus/komitt/compare/v0.2.5...v0.2.6) (2026-12-07)


### Features

* **ui:** wrap long PR titles and copy selected PRs for Slack ([796c78f](https://github.com/hebus/komitt/commit/796c78f4c0645dc83a362a1cd90d746ef0b986c2))

## [0.2.5](https://github.com/hebus/komitt/compare/v0.2.4...v0.2.5) (2026-12-07)


### Features

* **ui:** add a button to open the repository in the browser ([91253e1](https://github.com/hebus/komitt/commit/91253e1842328d0ad9ca55c44082912e080ba1ab))

## [0.2.4](https://github.com/hebus/komitt/compare/v0.2.3...v0.2.4) (2026-12-07)


### Features

* **ui:** copy the source branch from the detail view too ([259c470](https://github.com/hebus/komitt/commit/259c47054be837e3f63faaa30e915b6845867535))
* **ui:** show the source branch on PR cards with a copy to clipboard ([705d355](https://github.com/hebus/komitt/commit/705d355e0eb3e0bdee033bb604cf21dcd998abd8))
* **ui:** show the source branch on PR cards with a copy to clipboard ([1c505b2](https://github.com/hebus/komitt/commit/1c505b2c26a44eb84899a1b2842cf67f423d232c))

## [0.2.3](https://github.com/hebus/komitt/compare/v0.2.2...v0.2.3) (2026-12-04)


### Features

* **ui:** header with the layout controls, skeletons, light avatars, bot avatars ([1b70a7b](https://github.com/hebus/komitt/commit/1b70a7bb01eba8a502b732a4828255bbc67215e2))
* **ui:** header with the layout controls, skeletons, light avatars, bot avatars ([4e6d826](https://github.com/hebus/komitt/commit/4e6d826f160b5cb365135365593f9bdad4c93155))


### Bug Fixes

* **window:** the minimum width is 460px, the tab row needs it in compact layout ([a9516bb](https://github.com/hebus/komitt/commit/a9516bb7eb2c8ea2ff082832ce1637cc7bccc436))

## [0.2.2](https://github.com/hebus/komitt/compare/v0.2.1...v0.2.2) (2026-12-03)


### Features

* **actions:** always offer Approve in the action menu ([bf206fc](https://github.com/hebus/komitt/commit/bf206fcd209ff34d045b0d29f686248e9a0f7034))
* **filters:** replace Approved tab with a To do tab ([23250ce](https://github.com/hebus/komitt/commit/23250ce28bab90c28df9260ec425895024ba5954))
* **layout:** board/compact toggle on the dashboard, and a "Force this layout" setting ([524f4e4](https://github.com/hebus/komitt/commit/524f4e400532cdd8f5404d148b8ed8edf4b1fe2f))
* **notifications:** clicking a toast opens the PR/MR in the app ([540982e](https://github.com/hebus/komitt/commit/540982eb4bec65d1ecdad80353842c21e13ee0b7))
* **search:** !123 finds a PR/MR number, #ES-123 a ticket id ([cdb9bbb](https://github.com/hebus/komitt/commit/cdb9bbb8dcb7c4ba70ceb088481d017c2d89bf5d))
* **settings:** the token page link in Sources is clickable ([61c95c9](https://github.com/hebus/komitt/commit/61c95c969d232d2516035571ae80d274d41bc462))
* To do tab, layout toggle, search by PR number / ticket, and fixes ([e8281ef](https://github.com/hebus/komitt/commit/e8281ef8ef89bcc9bc5e9e737e59171ac2795740))


### Bug Fixes

* **dashboard:** cards no longer scroll above the repo header, and no gap at the end of a column ([479cd21](https://github.com/hebus/komitt/commit/479cd21eb58fee97203892ac5956baa1a4efd327))

## [0.2.1](https://github.com/hebus/komitt/compare/v0.2.0...v0.2.1) (2026-12-03)


### Features

* **dashboard:** add-column button is a centred dashed "+" ([d7ac03b](https://github.com/hebus/komitt/commit/d7ac03bf3fb7dd0fdfeecc1dbf59649e8f079a71))
* **dashboard:** kanban columns instead of the masonry grid ([59966ae](https://github.com/hebus/komitt/commit/59966ae8fb5d0e215a50a12aed756a7c0d3b7a2b))
* **dashboard:** kanban columns instead of the masonry grid ([cca0197](https://github.com/hebus/komitt/commit/cca0197947b1c7013d15969660e8bca0cd7bd170))
* **layout:** compact mode and bottom sheet for the open PR ([6342fa5](https://github.com/hebus/komitt/commit/6342fa57b30d880f3e881b2e1d42de5deefaeebc))
* **layout:** compact mode and bottom sheet for the open PR ([aba893d](https://github.com/hebus/komitt/commit/aba893dbb77a18a125176aaf203a1a24435a0c43))

## [0.2.0](https://github.com/hebus/komitt/compare/v0.1.21...v0.2.0) (2026-12-03)


### Features

* **config:** share the settings between the dev build and the installed app ([9106ad9](https://github.com/hebus/komitt/commit/9106ad9eb29ad92c2e3be1d36d186f96b986f7fc))
* **detail:** a menu next to the main action for the other steps ([c7c2ab4](https://github.com/hebus/komitt/commit/c7c2ab499d65c110703a92f7c4cadd00632f8448))
* **highlights:** colour the sidebar rows whose title matches a rule ([fb76b7c](https://github.com/hebus/komitt/commit/fb76b7c8dcf26569dc6a107e4189768f91e2aa8d))
* **highlights:** faded to bright intensity per rule ([1407a28](https://github.com/hebus/komitt/commit/1407a28d2da31b33263907d975d13ceb2d660317))
* **highlights:** text colour per rule, automatic for contrast ([7b6ab59](https://github.com/hebus/komitt/commit/7b6ab594810ba391092439845ebbd9b48fe65dee))
* Komitt Dev build for npm run tauri dev ([b91914f](https://github.com/hebus/komitt/commit/b91914f7cd9e33e51f747ae5bf46b588d1af43cd))
* **pipeline:** replay a single job of a pipeline ([878dba2](https://github.com/hebus/komitt/commit/878dba2d4fd67514df2c4e60d477d1d04ff58c47))
* settings rework, highlights, action menu, job replay, Komitt Dev build ([af62265](https://github.com/hebus/komitt/commit/af62265097759c0beceeca42f849edc603b80967))
* **settings:** categories on the left, content on the right, like Tracket ([a233fe3](https://github.com/hebus/komitt/commit/a233fe3baa15b01fb11a1e05005338431e476e79))
* **settings:** General first, Check for updates in About; restore the updater ([880c4cc](https://github.com/hebus/komitt/commit/880c4cc4c813842ef2a1792cfcec2b911d244136))
* **sidebar:** show all the PR labels under the author and date ([f621b7e](https://github.com/hebus/komitt/commit/f621b7e65af64743abe9ea103e72c673d6bcde0f))
* the PR number is a link to the provider's page ([049650c](https://github.com/hebus/komitt/commit/049650c280d3e333ade1e8c49aa12096eacddfa7))


### Bug Fixes

* **settings:** notifications are in-app, not OS notifications ([a9a0519](https://github.com/hebus/komitt/commit/a9a05199dcf60a37cbe4e1def5cd1b6adc043a2f))
* **sidebar:** tab labels no longer vanish under the sliding highlight ([5ad4566](https://github.com/hebus/komitt/commit/5ad456662a9c74a710eed0ee080912561a09a365))


### Miscellaneous Chores

* release 0.2.0 ([e900c85](https://github.com/hebus/komitt/commit/e900c851e009c523f9b1ded5e1c0b7c272128668))

## [0.1.21](https://github.com/hebus/komitt/compare/v0.1.20...v0.1.21) (2026-12-02)


### Features

* bento dashboard, drag-and-drop repository order, foldable branches, landing page ([f3a2de5](https://github.com/hebus/komitt/commit/f3a2de55c5a74ebce91d3b7bccd3bf05290c3d1b))
* **demo:** browser demo mode with fictional data ([a8c9d1b](https://github.com/hebus/komitt/commit/a8c9d1b676c47b4e53d2e77754f5ff7a4df5b173))
* **ui:** bento masonry layout on the dashboard ([1e2f645](https://github.com/hebus/komitt/commit/1e2f6458ef363d6038f117112581650dedfd0331))
* **ui:** drag and drop the repositories into an order of importance ([1bdcdb0](https://github.com/hebus/komitt/commit/1bdcdb0492aa6a1915eabdbbee3827332980b383))
* **ui:** fold the pull requests of a target branch ([a706f9c](https://github.com/hebus/komitt/commit/a706f9c9aa91f0d9a1c48ab40a99f5db7cab93c1))
* **ui:** remember folded repositories and branches between launches ([c55391c](https://github.com/hebus/komitt/commit/c55391c39f088d0c66a968ae177bd162674061af))


### Bug Fixes

* **ui:** restore list markers in rendered Markdown ([82efedb](https://github.com/hebus/komitt/commit/82efedb5539d5683c86535312094f58194310701))

## [0.1.20](https://github.com/hebus/komitt/compare/v0.1.19...v0.1.20) (2026-12-02)


### Features

* **api:** PR detail, PR actions and signed-in user for GitHub and GitLab ([51816f7](https://github.com/hebus/komitt/commit/51816f75ef03a0876938e291fd052bf5446d7297))
* **config:** import the settings of the pre-Komitt install on first launch ([f6ae65d](https://github.com/hebus/komitt/commit/f6ae65d3401d69ff2ee4c5a58b8167c04e10b532))
* Komitt redesign (dashboard, split view, PR detail and actions) ([35010e8](https://github.com/hebus/komitt/commit/35010e8f90b08c65407fbccd01b1c9c744c43a26))
* **ui:** dashboard and split view with PR detail and actions ([c258d1b](https://github.com/hebus/komitt/commit/c258d1b30b24b6cd7d58267de78b0dad2ba2c02e))
* **ui:** Komitt design foundations ([44ac3ad](https://github.com/hebus/komitt/commit/44ac3ade43fa6651382b8f59acadb542ab5afde2))

## [0.1.19](https://github.com/hebus/komitt/compare/v0.1.18...v0.1.19) (2026-11-26)


### Features

* select several PRs/MRs and copy their links for Slack ([e3532ac](https://github.com/hebus/komitt/commit/e3532ac1c7e7ee6207ad94958c7b8a68f36f2cda))
* select several PRs/MRs and copy their links for Slack ([8421095](https://github.com/hebus/komitt/commit/8421095b73a4f62ff1c8cfcd1531ee2197f88c6e))

## [0.1.18](https://github.com/hebus/komitt/compare/v0.1.17...v0.1.18) (2026-11-25)


### Bug Fixes

* **ci:** restore platforms dropped from latest.json by concurrent macOS jobs ([6c98c60](https://github.com/hebus/komitt/commit/6c98c608c3edfaf9954642fad7087f32d99add2c))
* **ci:** restore platforms dropped from latest.json by concurrent macOS jobs ([fcf76eb](https://github.com/hebus/komitt/commit/fcf76eb8c581f6f924e536fad27cafbdaa28590c))

## [0.1.17](https://github.com/hebus/komitt/compare/v0.1.16...v0.1.17) (2026-11-25)


### Bug Fixes

* **ci:** add the `format` field to latest.json for the GPUI updater ([bc5575a](https://github.com/hebus/komitt/commit/bc5575a43958f79d584179f5268bd4a64bd4a0ab))
* **ci:** add the format field to latest.json for the GPUI updater ([286c326](https://github.com/hebus/komitt/commit/286c3260077704ddcd7c04bf6d4f734ce4368ec6))

## [0.1.16](https://github.com/hebus/komitt/compare/v0.1.15...v0.1.16) (2026-11-25)


### Bug Fixes

* **ci:** fetch full history before amending the release commit ([d688424](https://github.com/hebus/komitt/commit/d688424ccbbadd73d67b1b9e806b0a0fbe8e447d))
* **ci:** fetch full history before amending the release commit ([390c077](https://github.com/hebus/komitt/commit/390c07769202f745cca1139158f326a2b5644afd))


### Reverts

* back to Tauri + React, with the post-GPUI app features ([#32](https://github.com/hebus/komitt/issues/32)) ([e01bc2f](https://github.com/hebus/komitt/commit/e01bc2f4d943c5507668e504b1a26cdbf1de6cf8))

## [0.1.15](https://github.com/hebus/komitt/compare/v0.1.14...v0.1.15) (2026-11-24)


### Features

* **card:** highlight upmerge PRs with a badge and background ([5ac9bff](https://github.com/hebus/komitt/commit/5ac9bffe84154825d72b923e23ab0bfa404a5b9d))
* **card:** highlight upmerge PRs with a badge and background ([8ccd1d8](https://github.com/hebus/komitt/commit/8ccd1d80dc87a3d81416c467cf3889120bee3d20))

## [0.1.14](https://github.com/hebus/komitt/compare/v0.1.13...v0.1.14) (2026-11-24)


### Features

* **card:** add copy URL button next to the title ([1d2374c](https://github.com/hebus/komitt/commit/1d2374c3f7a6a955324b4de060eb5512de221ecb))
* **card:** add copy URL button next to the title ([5564d2a](https://github.com/hebus/komitt/commit/5564d2ac5d125409c25193dc42707859c0944676))

## [0.1.13](https://github.com/hebus/komitt/compare/v0.1.12...v0.1.13) (2026-11-15)


### Bug Fixes

* **card:** revert merge PR/MR button ([b9cf582](https://github.com/hebus/komitt/commit/b9cf58269fe4666f8d7889a973233d73c88133ab))

## [0.1.12](https://github.com/hebus/komitt/compare/v0.1.11...v0.1.12) (2026-11-13)


### Features

* **card:** merge PR/MR from the app when mergeable ([dca4124](https://github.com/hebus/komitt/commit/dca41243747fb5d2029103e8eeb4531c5b1bbc44))
* **card:** merge PR/MR from the app when mergeable ([395bf23](https://github.com/hebus/komitt/commit/395bf23a981d8f78db9f9feb5aefbc350bb4966d))

## [0.1.11](https://github.com/hebus/komitt/compare/v0.1.10...v0.1.11) (2026-11-12)


### Features

* **settings:** support github.com alongside GitHub Enterprise ([ff0dec5](https://github.com/hebus/komitt/commit/ff0dec570793f738e0f127521c9b12eeccce965b))
* **settings:** support github.com alongside GitHub Enterprise ([7ef133b](https://github.com/hebus/komitt/commit/7ef133b10efbd313cd9a4de64830c518433d1cbf))

## [0.1.10](https://github.com/hebus/komitt/compare/v0.1.9...v0.1.10) (2026-11-12)


### Bug Fixes

* **ui:** make the scrollbar follow the mouse wheel on the PR list ([2046319](https://github.com/hebus/komitt/commit/2046319c824326f210e6c9a1f852d6e8d07fdd78))
* **ui:** make the scrollbar follow the mouse wheel on the PR list ([bf9bfe0](https://github.com/hebus/komitt/commit/bf9bfe039219d9fd749ca6e031e043187ef41f44))

## [0.1.9](https://github.com/hebus/komitt/compare/v0.1.8...v0.1.9) (2026-11-12)


### Features

* **ui:** show scrollbars on the PR list, notifications and Settings ([c4ae00d](https://github.com/hebus/komitt/commit/c4ae00dbf2ac47c001c3116abcd10377c329eeb0))
* **ui:** show scrollbars on the PR list, notifications and Settings ([c1fd71f](https://github.com/hebus/komitt/commit/c1fd71f1341bc053135ad9e793b386e0c775e014))

## [0.1.8](https://github.com/hebus/komitt/compare/v0.1.7...v0.1.8) (2026-11-11)


### Bug Fixes

* **release:** sign the installer with `cargo packager signer sign` ([d609b8d](https://github.com/hebus/komitt/commit/d609b8d3455671dc2e7784a773f5e6aea47a12b7))
* **release:** sign the installer with cargo packager signer sign ([6fb24d3](https://github.com/hebus/komitt/commit/6fb24d36c75c51386f56136f1a84360b8f05dfae))

## [0.1.7](https://github.com/hebus/komitt/compare/v0.1.6...v0.1.7) (2026-11-11)


### Features

* rewrite the app in Rust with GPUI, replacing Tauri + React ([2cb34c4](https://github.com/hebus/komitt/commit/2cb34c4c33b3b644c39ba4d3d13c94fac06c0c27))
* rewrite the app in Rust with GPUI, replacing Tauri + React ([c19adcb](https://github.com/hebus/komitt/commit/c19adcba6a681fc8a85b9cd386023664e1bb3d90))

## [0.1.6](https://github.com/hebus/komitt/compare/v0.1.5...v0.1.6) (2026-11-07)


### Features

* **ui:** show a badge when the latest pipeline failed ([035784a](https://github.com/hebus/komitt/commit/035784a68e36649f518a7a530b1583c15716d267))
* **ui:** show a badge when the latest pipeline failed ([29b048d](https://github.com/hebus/komitt/commit/29b048dbcebb6a5222b938652f98747f0b212f82))

## [0.1.5](https://github.com/hebus/komitt/compare/v0.1.4...v0.1.5) (2026-11-06)


### Features

* **settings:** show the installed app version ([4709b4b](https://github.com/hebus/komitt/commit/4709b4bde6c71695e488f848eee0b47800172d08))
* **settings:** show the installed app version ([0a2988b](https://github.com/hebus/komitt/commit/0a2988b2f03e66fffde8858d606fbbabb0f314a4))

## [0.1.4](https://github.com/hebus/komitt/compare/v0.1.3...v0.1.4) (2026-11-06)


### Bug Fixes

* **ui:** mention MRs in the search placeholder ([9c76917](https://github.com/hebus/komitt/commit/9c769174c59f62e6e17793d719f81759c1591d62))
* **ui:** mention MRs in the search placeholder ([86fedb0](https://github.com/hebus/komitt/commit/86fedb0e6227f5c6252896aa60d6d6cd32747cb3))
