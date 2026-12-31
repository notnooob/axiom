# AGENTS.md

A map of Axiom for coding agents and new contributors: what the code is, where each thing lives, and the rules that aren't obvious from reading it.

Axiom is a TI-Nspire CX II CAS-style calculator that runs entirely in the browser. It's a static site built with Vite, React 19 and TypeScript. The CAS is Giac, compiled to WebAssembly and running in a worker. Python runs in Pyodide. Documents are stored in IndexedDB, and an optional AI assistant uses the student's own API key. It is GPL-3.0-or-later and derived from VCE Hub's CAS (see [Licence rules](#licence-rules)).

**Read `AGENTS.private.md` too, if it exists** in the repo root. It holds the maintainer's own setup (hosting, deploys, accounts and personal preferences), it isn't in git, and where it adds to or overrides this file, follow it.

## Commands

```bash
npm install
npm run dev       # fetches Giac and copies Pyodide (predev), then Vite on :5173
npm test          # vitest: unit tests, no browser, no Giac
npm run test:e2e  # e2e: the whole browser suite (run only what you touched, see below)
npm run build     # tsc --noEmit, then vite build to dist/ (prebuild fetches Giac)
npm run bench     # every Calculator command through the real engine → docs/cas-benchmark.md
node scripts/check-cas-correctness.mjs --n 40   # random exam-style inputs, answers checked numerically
npx vite-node scripts/probe-engine.ts "3→x" "factor(x^2-4,x)"   # lines through the real engine, one session, answers printed
npx vite-node scripts/oracle/compare.ts           # Axiom vs the real TI CAS: run scripts/oracle/cases.txt through oracle.lua in TI's Script Editor (how: its header), paste into eval-out/ti-answers.txt; report in eval-out/oracle-report.md
AXIOM_TNS_CORPUS=path/to/Documents.zip npm test  # .tns tests against your own files (never commit them)
npx vite-node scripts/dump-tns.ts file.tns        # a .tns file's XML, indented, to read how TI stores a page (never commit the output)
AXIOM_EVAL_KEY=… node scripts/ai-eval.mjs        # the assistant on a real model with your key (spends tokens; needs npm run dev)
node scripts/check-offline.mjs                    # the built app offline: Giac and Python from the cache (needs npm run build && npm run preview)
node scripts/make-icons.mjs                       # the install icons (public/*.png) from public/icon.svg; run after changing the icon
node scripts/make-banners.mjs [id …]              # the add-on store's banners (features/cas/addons/<id>/banner.png), drawn as HTML
node scripts/make-addon-shots.mjs [id …]          # the add-on store's captioned screenshots (features/cas/addons/<id>/screenshots/*.webp), from the running app (needs npm run dev)
node scripts/readme-shots.mjs                     # the README's pictures (assets/readme/*.png) from the running app (needs npm run dev)
npm run feedback:dev                              # the feedback board (feedback/) on :5175, D1 and R2 simulated; feedback:build, feedback:deploy
```

- **Before handing work back:** run `npx tsc --noEmit`, `npm test`, and the e2e test(s) for what you changed ([End-to-end tests](#end-to-end-tests) names them). Run the whole e2e suite only when you're asked to. A student-visible change needs an e2e test if it changes what the calculator does — an answer, a key, a menu, a page, a setting, a refusal; pure logic keeps its `*.test.ts`, and copy, spacing or colour needs none.

## Git and releases

- **Work on `main`.** Commit and push to `main`, never to `release`. Pull requests from contributors target `main` too, so their closing keywords ("fixes #1") close the issue when they're merged.
- **`release` is the production branch:** Cloudflare deploys useaxiom.app (and the feedback board) from it, and every other branch only uploads a preview version. Merge `main` into `release` and push only when the user says they're ready to release. Both branches are protected from deletion and force pushes.
- **Every change updates `CHANGELOG.md`.** Add it to `## Uncommitted` as a technical release note: what changed, where it lives (menu path, key, file or app) and what it replaced, under `### Added`, `### Changed`, `### Fixed`, `### Under the hood` or `### Good to know`, in the shape of the notes already there. **If a later change alters, moves or removes something already noted, edit that note** (or replace it with the new one) rather than adding a second: `Uncommitted` must always describe what the next release will actually be, so nothing is left out and nothing is described twice. A dev build's What's new opens on `Uncommitted` (`import.meta.env.DEV` in `screen/changelog-panel.tsx`), so you can read the entry as you write it; a release build never shows it. The file's own comment covers the format, and the embeds (`:::addon`, `:::keys`, `:::release`, `:::file`).
- **A release's pictures share one folder,** `assets/changelog/vX.Y.Z/`: `hero.png`, and every other picture its notes show (a figure, a gallery, a card's picture; the syntax is in CHANGELOG.md's opening comment), named for what it shows (`theme-paper.webp`). Pictures for the `Uncommitted` draft go in the next version's folder as you write the note; if the release gets another number, rename the folder and its paths in CHANGELOG.md in the release commit. Keep them small (WebP for screenshots, PNG only where transparency or the hero needs it): every one is in git for good.
- **Releasing** turns those notes into what a student reads:
  1. **The release hero** comes first: one picture of the release's most notable features, drawn as tiles round a big wordmark (after Droppy's changelog heroes, in Axiom's colours).
     - **Pick the features** from the release's notes: the six to eight a student would care about most (a new app or connection, a store, a big menu or sharing change), not fixes or plumbing. Each gets a tile with a caption of five words or fewer ("Your TI-Nspire on a cable").
     - **Every tile shows the real thing:** a piece of the running app (a screen, a panel, a menu), captured at 2× by `scripts/make-release-hero.mjs`, never a mock-up. The tiles and what they capture are written into that script for the release before (0.4.0's are there now), so change the captures and the layout to this release's features; the wordmark tile and the version tile stay.
     - **Run it:** `npm run dev`, then `node scripts/make-release-hero.mjs X.Y.Z "Month YYYY"` (`HERO_LAYOUT_ONLY=1` re-lays out the last captures without capturing again). It writes `assets/changelog/vX.Y.Z/hero.png` (2400 × 1500, transparent round the tiles).
     - **Check it in What's new:** a dev build shows a draft's pictures from the working tree. The hero is shown whole and opens full size on a click, so every caption must read at the panel's width, nothing may be clipped at a tile's edge (zoom a capture inside its crop if its border shows), and the panel's close button sits over the top-right tile's corner, so keep that tile's caption at its foot.
     - **Name it:** `![what it shows, tile by tile](assets/changelog/vX.Y.Z/hero.png)`, alone and first under the release's heading, makes it the hero.
  2. Bump `version` in `package.json` on `main` (semver). The page shows it in the header next to "Axiom", in Settings (`Legal` in `screen/dialogs.tsx`) and in Home ▸ Settings ▸ Status, through `__APP_VERSION__` in `vite.config.ts`).
  3. **Catch up on what's missing.** Before rewriting anything, add to `Uncommitted` every change since the previous release that has no note: `git log <previous tag>..main`, and anything that shipped in the previous version's tag but was never written down. Then check every note the other way: each must have a commit behind it in that range, and a note with none (a feature from an earlier release, or sample text) comes out.
  4. **Rewrite it all as user-friendly release notes** (this can be drafted under `## Uncommitted` before the version bump, as 0.4.0's was; once it is, later changes add to the draft in the same voice, with file names only under `### Under the hood`) under a new `## [vX.Y.Z](https://github.com/notnooob/axiom/compare/vPREV...vX.Y.Z) — YYYY-MM-DD` heading, at the top of the file: from the student's point of view, grouped by what they can now do, led by a short welcome ("We're excited to…" is fine). No contact addresses, no "Questions? Contact…", no commit hashes, no file lists (keep those in `### Under the hood`), and nothing left in `Uncommitted` but a fresh, empty draft.
  5. **The release commit is the last one on `main`:** `CHANGELOG.md`, the version bump and `assets/changelog/vX.Y.Z/` together, then `chore(release): vX.Y.Z`. `features/cas/screen/changelog.test.ts` checks the file parses; move its hero assertion from the draft to the new release.
  6. Merge `main` into `release` with `--no-ff`, tag it `vX.Y.Z`, and push `release` and the tag.
- **Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/):** `type(scope): summary`, written in the imperative and in lower case, with no full stop at the end.
  - Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `style`, `revert`.
  - Scope is optional and names the area, for example `calculator`, `graphs`, `geometry`, `engine`, `ai`, `tns` or `menus`.
  - Breaking changes get `!` after the type or scope, plus a `BREAKING CHANGE:` footer.
  - Example: `fix(engine): keep 14 digits in decimal mode`.
- **The AI eval** (`scripts/ai-eval.mjs`, cases in `ai-eval-cases.mjs`) drives the app with Playwright: run `npx playwright install chromium` once. Reports go to `eval-out/` (ignored by git).
- **Giac** (`public/cas/giac/1.9.0/`, 19 MB) and **Pyodide** (`public/pyodide/`) aren't in git. `scripts/fetch-giac.mjs` downloads Giac and checks its SHA-256, and `scripts/copy-pyodide.mjs` copies Pyodide from `node_modules`.

## Hard rules

- **No `.tns` files in the repo,** and no XML or content taken from them. These are users' documents and TI's files. Tests use `AXIOM_TNS_CORPUS` pointing at a local zip.
- **Behave like the handheld.** Menus, key sequences, answers, wording and screen layout follow the TI-Nspire CX II CAS. When the handheld does something odd, copy it and say why in a comment. Greyed menu items mark handheld features that aren't built yet, and they keep their place.
- **Menu positions are a contract.** An item's key (1–9, then A–Z) comes from its position, so students' muscle memory ("menu 3 1") depends on it. Never reorder or remove an item to make room; add a greyed placeholder instead (`off(...)` in `menus/types.ts`). The one thing allowed after a menu's last item is the Packs submenu (`extend.ts`), which no handheld key reaches.
- **Write in our own words.** Help text, syntax lines and warning messages are written fresh, never copied from TI's manuals. TI is a trademark (see NOTICE).
- **Nothing leaves the browser** except calls to the AI provider the student has configured, using their key. There are no analytics and no server.
- **Core is the handheld; everything else is an add-on.** What the handheld does, plus files and working offline, is core. Anything the handheld doesn't do, anything heavy, and anything that needs the network is an add-on (`features/cas/addons/`), downloaded only when the student installs it. An add-on never changes the handheld's menus, keys or screen layout (the one exception is `extend`, for Packs: a Packs submenu after a menu's last item, and key combinations the handheld and Axiom leave free), never changes the engine's answers, never reads another add-on's data, never runs in Press-to-Test unless its entry allows it, and never sends anything anywhere but the hosts it declares.
- **Accessibility.** Screen-reader output goes through `features/cas/a11y.ts` (one live region). Everything the mouse can do should also be possible from the keyboard or keypad.

## Licence rules

- **New files** start with `// SPDX-License-Identifier: GPL-3.0-or-later`.
- **Files that carry `// Copyright (C) 2026 VCE Hub…`** came from VCE Hub's CAS. Keep that line; GPL §4 requires it.
- **Big changes** need a note in `NOTICE.md` → "Axiom's modifications" (§5a): name the app or area there, not individual files.
- **Ported code** (TnsTools, amicro, beUI) keeps its own header and its entry in `NOTICE.md`.
- **Personal names** don't go in NOTICE; use "the Axiom contributors".

## Layout

```
index.html, src/main.tsx      entry: fonts, global CSS, <CasApp/>, toasts
src/index.css                 Tailwind v4 theme (cas* colours, fonts, motion)
src/privacy.tsx, src/route.ts the privacy notice at /privacy (PRIVACY.md, after a plain-language
                              summary) and the address helpers both pages share; main.tsx draws one
                              or the other, and public/_redirects rewrites /privacy to the app
components/motion/, components/agents/
                              beUI components (MIT, beui.dev), the whole UI around the screen and the
                              assistant: buttons, menus, dialogs, tooltips, the chat (agents/); helpers in lib/
features/cas/                 the calculator (almost everything)
components/markdown.tsx       the assistant's replies (Streamdown, KaTeX), code as beUI's CodeBlock
shared/lib/tokens.ts          colour palette (palette.casInk, casScreen …), one source of hex values
shared/lib/utils.ts           cn() with tailwind-merge set up for our custom text sizes
public/cas/worker.js          the Giac worker; public/_headers: COOP/COEP for static hosts
public/sw.js, src/offline.ts  the service worker (offline cache of the core, the installed add-ons and Python once it's on + COOP/COEP) and its registration;
                              scripts/precache.mjs lists dist/ for it after each build (vite.config.ts)
public/manifest.webmanifest   the installed app: icons, and opening .tns/.py files (cas-app.tsx, launchQueue);
                              src/install.ts holds the browser's install prompt for Legal's Install app
scripts/                      fetch-giac, copy-pyodide, check-cas-correctness
docs/cas-benchmark.md         generated by npm run bench: command parity and menu coverage
assets/readme/                README images: the PNGs from scripts/readme-shots.mjs, how-it-works.svg by hand
feedback/                     the feedback board at feedback.useaxiom.app: its own Cloudflare Worker (worker/: API, D1, R2,
                              Turnstile on new posts, the Axiom sign-in at /admin, the agent API at /mcp and /api/agent/*,
                              which reads everything and comments, posts, edits and deletes as Axiom) and page (src/), sharing Axiom's theme and beUI through @/; nothing in the
                              calculator imports it. feedback/README.md is the deployment guide
```

The `@/` import alias is the repo root (`vite.config.ts`, `tsconfig.json`).

## `features/cas/`: the calculator

### The shell

| File | What it is |
|---|---|
| `cas-app.tsx` | **The shell** (~9,100 lines). It owns the document, settings, engine, menus, wizards, dialogs, undo, problems and file handling. Every key from the keyboard or keypad goes through `handleKey`, which sends it to the open menu or dialog, or else to the active page. Menu actions arrive in `runAction` (app ids like `geoTool:circle`) and wizard results in `wizardDone` (build strings like `saveas:…`, `geostore:…`). It also builds the `AgentHost` the AI tools use (`agentHost`). Search for those names to find your way around. |
| `key-queue.ts` | What's typed while an entry is worked out waits here and is then done in order. In `cas-app.tsx`, anything new that types, opens or changes a page goes through `hold`, anything that works out an entry calls `begin`, and a page change made after an `await` goes through `update` or `updatePage`, which hold keys until it's drawn. `CasEngine.entry` gives an entry its own `giac`, which `stop()` (Esc) or a second timeout ends. |
| `extend.ts` | **What packs add to the shell** (the `extend` add-on permission, for Packs): commands in a Packs submenu appended after the page menu's last item (`withPacks`) and in the command palette, key combinations (`comboOf` by physical key; `reservedReason` keeps the handheld's, Axiom's and the browser's; first pack to claim one keeps it, and a key is only live on the pages its command is for), dialogs (`DialogSpec` → a wizard with `blocks`, `buttons`, per-option `previews` and `resolve`) and events (`evaluated`, `pageChanged`, emitted by `cas-app.tsx`). Pure, tested. |
| `keys.ts` | The `Key` union. The keyboard (`keyFromEvent`) and the on-screen keypad produce the same keys, so apps never see raw DOM events. |
| `text-box.ts` | Keypad keys in a plain text box (`textBoxKey`), shared by the Python editor and the Program Editor. |
| `state/document.ts` | The document model: problems → pages (1.1, 1.2 …), the `Page` union (one variant per app), and `newPage(kind)`. |
| `state/persist.ts` | The Scratchpad in `localStorage`. |
| `state/setup.ts` | Handheld Setup (text size, haptics, keypad layout, start-up, animations) and Make Default's settings for new documents, kept with `pref`. |
| `state/ptt.ts` | Press-to-Test: read once as the page loads (`PTT`); entering and ending it reload the page. While it's on, `files/store.ts` and `state/persist.ts` use their own test storage, `engine/restrict.ts` refuses the switched-off commands in every `evaluate()`, and files can't be brought in. |
| `files/store.ts` | My Documents in IndexedDB. A record's `made` tells a document from an older one with the same path; `onChange` fires after an add, save or rename. |
| `files/backup-plan.ts`, `files/backup-folder.ts`, `files/backup.ts`, `screen/backup-settings.tsx` | The folder backup (Settings ▸ Backup, Chromium on a computer) and the reminder. The plan is pure and shared with `backupAll`; `backup-folder.ts` writes into a directory handle, never deletes, and replaces only files its ledger shows are Axiom's and unchanged; `backup.ts` holds the handle and ledger (IndexedDB `axiom-backup`), the timing, the lock across tabs and the permission. Off in Press-to-Test. |
| `files/home.tsx`, `files/browse.tsx` | The Home screen and the file browser. |
| `files/share.ts` | Share links: the whole document, with what it holds twice left out where it comes back exactly (`lean`/`fatten`: a row beside its text, a column's values beside its cells, a list's definition beside its column), packed and deflated against a frozen dictionary (`share-dictionary.ts`: never edit it, a new one needs a new prefix), in the URL's `#=` fragment (never sent to the server); opened as a new unsaved document. |
| `screen/share-menu.tsx` | The Share panel under the screen (not on the handheld, so not in the doc menu): the document's link with Copy, the share sheet, email and a QR code (`qrPath`, drawn with uqr; none for a link too long for one), then the document as a file (`.axiom`, Axiom's own JSON with nothing lost, which `files/upload.ts` reads back, or `.tns`). Hidden in Press-to-Test. My Documents ▸ Back Up Everything (`backupAll` in `files/store.ts`) zips every document the same lossless way. |
| `screen/footer.tsx` | The foot of the page: Axiom's mark and name, who made it (an independent project, not TI's), **Report a bug** and **Feedback**, which open feedback.useaxiom.app (`feedback/`) in a new tab, **Privacy**, which opens `/privacy` (`src/privacy.tsx`), and **Source** at the row's far end, which opens the GitHub repository (`REPO_URL`, GitHub's mark drawn there as `GitHubMark`); all but Privacy are hidden in Press-to-Test. Two quiet lines, under the bar, in every theme. |
| `files/disk.ts` | Writing back to the computer's file the installed app was opened with (a record's `handle`); `public/sw.js` also takes files from the share sheet (`share_target`). |
| `screen/screen.tsx` | The 4:3 screen frame and its top bar. All sizes are in `cqw` units, so the screen scales as one piece. |
| `screen/capture.ts` | PNG screenshots. |
| `screen/dialogs.tsx` | A picture of the screen (`useScreenPicture`, the Share menu's Copy image and Download PNG), the engine pill (a dot in the page's chrome), notices, the GPL line (shown at the foot of Settings) and the message, error and slider dialogs. |
| `screen/settings-panel.tsx` | The page's Settings (the gear, wherever the theme puts it): the theme and the maths face, Handheld Setup's fields plus volume, keeping My Documents (`navigator.storage.persist`), the keyboard shortcuts and the GPL line (`Legal`, with Install app). Changes go through `applySetup` in `cas-app.tsx`; a theme or a face is picked beside the calculator and redraws the real page behind the dialog. |
| `screen/changelog.ts`, `screen/changelog-panel.tsx`, `screen/changelog-embeds.tsx` | What's new: `CHANGELOG.md` read from the `release` branch (the copy this build shipped with until it answers, and offline), cut into releases with each release's first picture as a hero. A release build never shows the `Uncommitted` notes; a dev build opens on them. `changelog-panel.tsx` is the modal (a timeline of releases, then each release's hero, masthead, contents list and sections, with a slim bar marking the section in view): the version in the header opens it, and it opens once by itself after an update (`seenVersion`), or any time with `?whatsnew`. `changelog-embeds.tsx` draws the live pieces a note can hold (`[x](#addon:id)`'s name link and preview, `:::keys`' keycaps, `:::release`'s jump, `:::file`'s link, and `Pictures`: the hero, a figure, a gallery or a card's pictures, each opening full size in beUI's image viewer), and a `- [x]` task line is beUI's checkbox. The picture syntax is in CHANGELOG.md's opening comment; `tests/whats-new.e2e.ts` covers opening one. |
| `screen/themes.ts`, `screen/layouts.tsx`, `math/font.ts` | The page's themes. Each is a layout (`Layout`) plus the `cas*` colours as CSS variables on the shell: where the controls sit (a header, an activity bar, a labelled sidebar, a toolbar, a dock, an island, a strip under the screen) and how an add-on opens. Studio, Desk and Island open windows (`FloatingPanel`), which dock against either edge; the rest give a panel a slot of its own (`PanelWindow`'s `slot` in `addons/kit/panel.tsx`: Split's tabbed pane, Graphite's and Rail's column, Deck's keypad place, Paper's page pulled out beside the device, Dock's window rising out of its icon), and on a phone every one opens add-ons as a sheet over the keypad (held sideways, over the keypad's side with the screen in view beside it: `slotPlace` in `cas-app.tsx`; Split keeps its page under its tabs). `cas-app.tsx` arranges the page from it and sizes the calculator to the room left (`layoutSizes`), so a panel shrinks it whole and it moves aside on the panels' spring; `layouts.tsx` holds the pieces (add-on icons, Share, ⋯ with Clear all, Split's pane, Paper's tabs, the Island). The choice is the `theme` pref. `math/font.ts` is the screen's maths face, picked in the same Settings dialog (Libertinus by default, then STIX Two, Source Serif and Literata), applied to `--font-casmath` so the screen, the dialogs and the assistant all follow it. A light theme's panels take their colours from `LIGHT` (`kit/panel.tsx`) and their coloured text from `[data-tone="light"]` (`src/index.css`), and `kit/tones.test.ts` fails on a tint with no deep shade there. `text-muted-foreground/NN` is drawn at full colour in every theme, so don't rank text by fading it; `mathStack()` gives the same stack to the canvas and SVG that draw maths outside the DOM. |
| `state/undo.ts` | Per-page undo stacks: `recordStep` and `undoStep`, `recordDrag` (a point dragged in Data & Statistics) and `carrySheet` (changes that aren't the student's steps), `joinSteps` (one Assistant call as one step, through `AgentHost.asOneStep`); `undoStep` tells the shell what the engine needs (`Settle` → `settleUndo` in `cas-app.tsx`). Pure, tested. |
| `graphs/definitions.ts` | A Graphs page's curves as engine definitions (`pageDefinitions`, async: it asks the engine). Define sequences through `sequenceDefinition` and `sequenceCalls` here, or their calculus loses the document's angle. |
| `graphs/sequence.ts` | A page's sequences as engine definitions and their terms (`seqTerms`), each able to use the others'. `seqCalls` makes them functions the Calculator can call (`u1(5)`); `cas-app.tsx` defines them on entry, on opening and on switching problems. |
| `keypad/keypad.tsx` | The on-screen keypad (our own drawing). |
| `a11y.ts` | What screen readers hear. |
| `sound.ts` | Interaction sounds (cuelume, Bubble theme): `cue(name)`; Handheld Setup's Sounds turns them off. |
| `toast.tsx` | Notifications: `toast(msg)`, `toast.success`, `toast.error`, `toast.loading` (pass `{ id }` to update one in place), drawn by beUI's Animated Toast Stack at the bottom centre. Each sounds its status through cuelume as it arrives or changes, and a long message splits into a title and the rest underneath (`splitMessage`). |

### Menus and dialogs: `menus/`

| File | What it is |
|---|---|
| `types.ts` | Menu tree helpers: `ins` (insert text), `tpl` (a template), `app(label, id)`, `wiz(...)`, `sub`, `off` (greyed), `rule`. |
| `menu.tsx` | Renders and animates menus. `menuKeyPress` handles their keys. |
| `wizard.tsx` | Form dialogs. A wizard's `build` string has `{0}`, `{1}` … filled from its fields. The result either goes into the entry line or, for app-level wizards, is handled in `cas-app.tsx` → `wizardDone`. A wizard can have an `aside` button that opens another dialog over it, and a `chart` of numbered colours. |
| `dropdown.tsx` | A dialog's dropdown list (wizards and the Finance Solver): ► or a click opens it, ▲▼ and Enter pick, and a long list scrolls or opens upward to stay on screen. |
| `calculator-menu.ts`, `graphs-menu.ts`, `doc-menus.ts` | Each app's menu, plus Ctrl+I/Ctrl+K and Settings. `doc-menus.ts` is the add-page list. |
| `palette.tsx`, `panels.ts` | The templates palette and the keypad's character panels. |
| `variables.ts` | The var key's list, and a variable's row in any menu: the order, the icon, the padlock, and what a page leaves out. |
| `menu-paths.ts` | Where a command is in the Calculator menu ("menu 3 1 · Algebra ▸ Solve"), from the real menu tree: `menuPathOf` for one command (the assistant's `calculate` adds it to each result), `menuCommands` for all of them (Key Coach's deck). |

Each other app's menu lives in its own folder: `geometry-menu.ts`, `data-menu.ts`, `lists-menu.ts`, `notes-menu.ts`.

### Maths entry and display: `math/`

- `tree.ts`: the 2D expression tree the entry line edits.
- `cursor.ts`: where the caret sits in that tree.
- `editor.ts`: pure editing functions; template behaviour follows the handheld.
- `ast.ts`: the parser for linear text such as `solve(x^2=2,x)` into an AST.
- `print.ts`: AST back to linear text.
- `render.tsx`: draws the maths in a serif face with stacked fractions and growing brackets.
- `latex.ts`: a row as LaTeX or MathML (Edit ▸ Copy as LaTeX / MathML, and MathML for screen readers in history), and pasted LaTeX turned into linear text (`fromPaste`).
- `builtins.ts`: which names print upright.

### The engine: `engine/`

An entry goes through these steps:

1. `math/ast.ts` parses the typed text.
2. `engine/translate.ts` turns the AST into a Giac command, handling renames, argument order and the commands the handheld has but Giac doesn't. `giac-reserved.ts` gives users back names that Giac reserves.
3. `engine/client.ts` sends it to the worker one command at a time. If a command times out, the worker restarts and replays the definitions.
4. `engine/format.ts` turns Giac's output back into an AST.
5. `engine/canonical.ts` rewrites it into the handheld's normal form, and `decimal.ts` applies the handheld's 14-digit decimal arithmetic.

Every name in a Giac program Axiom writes (locals, parameters, dummies) has a capital in it: Giac's functions see their caller's names, and nothing typed can have a capital. A name ending `_d`, `_f`, `_i`, `_l`, `_s` or `_v` is a typed one to Giac, so names go through `giacName` and `userName`. `graphs/names.test.ts` checks the graph ones. A function's ° and ∠ are stored as `acos(-1)` (`HALF_TURN` in `translate.ts`), which Giac reads as π, 180 or 200, so they follow the angle the function is called in: never write an angle factor into a definition. A function's calculus is stored for every angle (`inEveryAngle`, `eval-limit.ts`). `sourceNote` (`eval-source.ts`) saves a one-line function's definition as typed in `src_<name>_`, before the function; Recall Definition, `.tns` export, the function table, `refused3d` and `expr(` read it (older documents have only `given_<name>_`).

`engine/evaluate.ts` (~5,700 lines) runs those steps for one entry, including special cases like Define and `|` (with). The statistics commands (and CopyVar) are in `engine/eval-stats.ts` and the finance ones in `engine/eval-finance.ts`. `engine/stat-members.ts` is what a statistics command leaves: the document keeps one line (`stat_results_:="…"`, or `stat1_results_` for a copied group), and running it through `statCommands` makes every `stat.` variable; `statNames` and `statDefinitions` say what it stands for. `fMin` and `fMax` are `engine/eval-extremum.ts` (every place of a repeating function, bounds, poles; it refuses, with `NoExtremum`, one it can't stand behind); `engine/eval-families.ts` gives a sine, cosine or tangent equation every solution, with the n its domain keeps; `expr`, `string`, scalar functions over a list and what a matrix cell may hold are `engine/eval-parts.ts`. A stored condition is held unevaluated (`w:='(x=1) and (y=2)'`): `withConditions` (`eval-conditions.ts`) puts it in an entry before Giac sees it, `conditions.ts` (pure) writes joined conditions the handheld's way, `eval-given.ts` works out values after a `|` that rest on each other, and `eval-relmath.ts` does arithmetic on them. Read a stored value as `[name]`: alone, Giac adds its decimal. A Func with a Disp, a setMode or a condition to keep runs line by line (`shownCalls`, `eval-program.ts`). The Catalog's functions Giac has no word for are `catalog-functions.ts` (translation) and `eval-catalog.ts` (worked out before the engine); `truth.ts` is true and false in a calculation; `eval-typed.ts` holds what's refused only as it's typed (`evaluate()`'s `typed` option, set by a Calculator page and the Program Editor's Store, never when a document is worked out again), with `eval-arguments.ts`, the table of what each Catalog function takes. `eval-square.ts` is functions of a matrix, and `joined.ts` relates the names in joined conditions. `solve` for a letter with its conditions is `eval-isolate.ts`; Taylor polynomials `eval-series.ts`; factoring over decimals `eval-factors.ts`; a piecewise's value, slope and integral `eval-piecewise.ts`; what a distribution takes `eval-distribution.ts`; sums of inverse tangents `arctan.ts`; `eigVl` and `eigVc` `eigen.ts` (LAPACK 3.0's dgeev, whose signs and order the handheld has). `ERROR_CODES` in `program.ts` gives `errCode` its numbers. `domain()` is `engine/eval-domain.ts` (Giac's answer, or a periodic one worked out there) written the handheld's way by `engine/domain.ts` (pure, tested). `engine/stats.ts` and `engine/finance.ts` work in plain numbers (regressions, quartiles, TVM, amortisation). `engine/warnings.ts` holds the ⚠ messages. Units (`1_ft`, `▶_m`, the Unit System) are `engine/units.ts`: translate.ts writes a unit as its SI value times `axunit_` symbols, and `showUnits` writes an answer's symbols back in the system's units.

How an answer is written: `mixed.ts` (decimals beside exact numbers; `spread` in `format.ts` says which commands make every number one), `brackets.ts` with `eval-quotient.ts` and `eval-derivative.ts` (brackets kept), `trig.ts` (sin, cos and tan of one angle together), `phase.ts` (the angle in them; last, because it depends on the angle mode), `eval-integral.ts` and `integral-forms.ts` (antiderivatives, by family), `constants.ts` (terms without a letter: order, one fraction, brackets), `logs.ts` (a sum's logarithms together), `factor-form.ts` (factor's brackets and root pairs), `tangent-form.ts` (tangent and normal lines), `familiesWritten` in `eval-families.ts` (a wave's solutions), `eval-sum.ts`, `products.ts` and `roots.ts` (sums, powers, roots), `plus-minus.ts` (±), `eval-held.ts` (calls left as typed) and `eval-noise.ts` (solutions that break their condition). The dotted operators have one translation (`pointwise` in `translate.ts`) and one way of printing (`dotted` in `math/print.ts`). `steadily` (`eval-source.ts`) runs an entry that looks for roots with Giac's random numbers fixed, then puts the student's back: don't call `srand` anywhere else. Factoring resets `with_sqrt(1)`, which a solved cubic leaves off.

`benchmark-cases.ts` and `benchmark.test.ts` are the parity benchmark (`npm run bench`); the test is skipped in a normal `npm test`.

**Problems and variables.** All pages in a problem share one set of variables. The engine holds only the active problem's variables. Switching problems saves the current definitions into `doc.problems`, restarts Giac and replays the other problem's definitions (`cas-app.tsx`, the effect on `activeProblem`). `e.remember(cmd)` records a definition so it can be replayed. Anything that defines a variable must call it, the way `notesEvaluate`, `recalcLists` and the stored-Geometry-measurement sync do.

### The apps

Each app has a pure key or click model plus a view, so the logic can be tested without React.

| App | Folder | Model (pure) | View | Notes |
|---|---|---|---|---|
| Calculator | `calculator/` | `calc-keys.ts` | `calculator-app.tsx`, `history.tsx` | Enter returns an effect, which `cas-app.tsx` runs. |
| Graphs | `graphs/` | `graph-keys.ts`, `model.ts` | `graphs-app.tsx`, `sliders.tsx` | `analyze.ts` covers plot samples and Analyze Graph. Functions are `f1(x)…` in the engine; `variables.ts` lists a page's other graphs as functions (`r1`, `x1`, `rel1`, `z1`), and the `sentCurves` effect in `cas-app.tsx` defines and deletes them (a page with `xml` defines none). A page's own Graphing Angle applies to its plot, trace, Analyze Graph and 3D (`giacIn` in `engine/client.ts`); its split-screen table stays in the document's angle (`tableGiac`), as on the handheld. Numbers on the page are written by `pageNumber` (`graphs/model.ts`, on `geoFormat` in `geometry/numeric.ts`), a graph's label by `labelRow`, axis ends by `endNumber` and ticks by `tickNumber`. A graph's colour is `autoColour` (`colours.ts`): by its own number on a page with `numbered`, the earlier order on one saved before. `family.ts`: a function giving a list is a family of up to 16 graphs, and graph i's number is n + i/1000; use `graphName` and `ownerFn`, never `f${n}`, for a tool's or mark's `fn`. `followMarks` (`analyze.ts`) works marks out again when a graph changes, and `placePointLabels` (`model.ts`) places their labels. `conditions.ts` holds Set Conditions for everything but functions, the axes, their names and numbers included (`page.axisConds`, by `AxisPart` in `targets.ts`); a 3D surface's are `look.when` and `look.by`. `conics.ts` works out Analyze Conics exactly (roots and roots of roots in `surd.ts`); `refused3d` in `view3d.ts` says what a 3D graph can't use, and `undrawn3d` what it takes but doesn't draw. `graphs-app.tsx` draws on two canvases, with `data-figures` layers between that `GeometryApp` fills with the figures' insides. The picture behind a page is `screen/page-picture.tsx`. Anything in `graphs-app.tsx` that asks the engine about a curve waits for `ready`, and a trace or a bound asks through `ask`: a document can open with a tool in use, and asking before its definitions are in can crash the engine and lose them. |
| Lists & Spreadsheet | `lists/` | `sheet.ts` | `lists-app.tsx` | A named column becomes a list variable for the problem. `statFormula` and `nextStatGroup` (`sheet.ts`) write a statistics result's formula and its `statN.` group; `recalc`'s `stats` says whether any result changed, and `stat.` is only taken back when one did. |
| Data & Statistics | `data/` | `plot.ts`, `keys.ts` | `data-app.tsx` | Draws plots from the problem's lists. `stat-vars.ts` gives a plot's regression as its command; the effect on `plots` in `cas-app.tsx` runs it when the plot is shown, its data change or something else takes `stat.` while it's on screen. `plotted.ts` names what else is plotted (`page.names`: `f1`, `v1`, `m1`), and the `sentPlotted` effect keeps those variables in step. |
| Notes | `notes/` | `model.ts` | `notes-app.tsx` | A contenteditable page with maths boxes evaluated in the problem. |
| Geometry | `geometry/` | `model.ts` | `geometry-app.tsx` | See below. |
| Python | `python/` | n/a | `python-app.tsx` | `runner.ts` and `worker.ts` run Pyodide; `shims.ts` provides TI's `ti_draw`, `ti_system` and the other `ti_*` modules. Python is off until the student turns it on (`enable.tsx`, the `python` pref): only then is Pyodide downloaded and kept offline, as the service worker's `python` entry. `variables.ts` answers `store_value`, `recall_list` and the rest through the shared `input()` buffer. |
| Program Editor | `program/` | `model.ts` | `program-app.tsx` | A page that opens beside another; Store goes through the engine's `Define`, and `program-menu.ts` is its menu. |
| Finance Solver | `finance/` | `tvm.ts` | `finance-solver.tsx` | A dialog, not a page. `tvmDefinitions` and `financeFrom` turn the form into the problem's `tvm.` variables and back; `storeFinance` in `cas-app.tsx` stores them. |
| Catalog | `catalog/` | `commands.ts` | `catalog.tsx` | The A–Z list with syntax lines in our own words. |

**Geometry (`geometry/model.ts`).**
- **The model:** objects (`GeoObj`) are each defined from earlier objects, and `resolve()` works out every shape in order. Moving a free point therefore moves everything built on it, including transformation images and measurements. Units are cm and degrees, except in an opened file's analytic window, which has its own (`point.unit`, `windowUnits`). Angles are worked out in degrees and shown in an `AngleUnit` (`DEGREE` in `numeric.ts`); `graphAngleOf` and `geoAngleOf` give a page's, Auto included: don't work it out anywhere else.
- **Main functions:**
  - `addSpec()` builds an object from a description; the AI's `construct_geometry` tool uses it.
  - `click()` and `transformWith()` handle pointing with a menu tool. Rotation and Dilation end by asking for a number through a wizard (`geoamount:`).
  - `remove()` removes an object and everything built on it.
  - `placeOn()` gives a point's place on an object. On a locus that is its driver's place (`driven`), not a fraction of the path; `settled()` converts points saved before.
  - `labels.ts` places names (`letterNewPoints` picks them). `hang {t,dx,dy}` places a measurement, an equation or a line's, circle's or polygon's label from its figure; a new label's comes from the pointer, and `dragHang` moves it, at most 2.03 cm from the figure. A transform's `corner` is the image whose vertex, end or centre it is.
  - `describe()` gives the agent's view of the page.
- **The view:** `geometry-app.tsx` draws SVG, handles hit-testing, dragging, panning, wheel zoom and grid snap, and stores the page's view in `page.view`. What's drawn on a Graphs page is the same view laid over the plot (`overlay`, `geoOfGraph` in `cas-app.tsx`), worked out in graph units and drawn through both axes (`GeoEnv.aspect` is only for what goes by the screen: angle arcs and labels). `graphMeasures` in `state/document.ts` says what it's measured in: u and the Graphing Angle, or cm and the Geometry Angle in Plane Geometry view. A Graphs page has two surfaces: `plane: true` marks what's on its plane, `GraphsPage.plane` is that view, `showsPlane`, `shownWindow`, `planeFigures`, `offPlane` and `geoShown` say what shows, and `withPlanes` upgrades older documents.
- **Stored measurements:** a measurement with a `store` name is synced into the engine as `name:=value` (the `storedGeo` effect in `cas-app.tsx`).

**Undo** (`state/undo.ts` → `recordStep`, `undoStep`; `cas-app.tsx` keeps the stacks) works per page:
- Calculator and Graphs pages undo their entry line and history; Graphs pages also their drawings, marks, pictures and view.
- Geometry pages undo their objects; one drag of a point is one undo step.
- Lists & Spreadsheet pages undo everything the sheet holds, and Data & Statistics pages their plot's setup; the engine's variables follow. A change to a sheet that isn't the student's own step goes through `updatePage` and `carrySheet`, never `setLists`.
- An evaluated line is a wall: undo doesn't go past it, because its definitions are already in the engine.

### `.tns` files: `tns/`

- `container.ts` (ZIP with TI's header), `method13.ts` (TI's encryption) and `tixc.ts` (TI's XML compression) are ported from TnsTools (MIT).
- `decode.ts` and `encode.ts` handle whole files.
- `import.ts` turns a decoded file into a document and `export.ts` does the reverse.
- `geographer.ts` reads TI's Graphs & Geometry card (TI.GeoGrapher) into a Graphs or a Geometry page; objects it can't follow are counted and the student is told. An imported page keeps its card XML (`xml`), written back on export until it's edited.
- A page with several apps (one card, several `wdgt`) imports as grouped pages (Page Layout); two apps side by side export as one card again. Functions and programs travel in the problem's `<sym>` (t 6 and 7, lines joined by `&#13;:`), and a Program Editor page as `TI.ProgramEditor` with its editor text tree (checked in TI's software).
- **Writing Graphs and Geometry pages:** `geographer-write.ts` writes a Graphs page (curves, sequences, custom plots, Diff Eqs), `geometry-write.ts` a Geometry page and what's drawn on a graph (`graphConstruction`), `graph3d.ts` writes and reads 3D Graphing, and `marks.ts` what Analyze Graph marked, Conics and dy/dx included (a conic's point must carry `xx`, `xy`, `qy` and `qr`, or the handheld freezes opening the file). `solvedRelation` writes a relation the handheld solves for y or x with its solution. What a card can't carry is an `UnwrittenKind`, counted by `graphsUnwritten` and `geometryUnwritten` and named to the student (`droppedMessage` in `export.ts`): never drop anything without it. The handheld has one system of differential equations a problem (`de1` in `<sym>`), so a second page's different one is left out (`otherSystems`); what Axiom doesn't show of the system (further initial conditions, a direction field, axes, the tolerance) is kept on the page (`GraphDE.starts`, `DESettings`) and written back, and `Imported.unshown` counts it for the student. Coordinates put their part of a Geometry figure in an analytic window. Sliders and stored values also go in `<sym>` (`geometrySym`), without which nothing on the handheld follows them. The handheld draws no image of a locus, so `lociOfImages` writes the locus of the image point. A hidden object an export adds must be in `HELPER_COLOUR` and be undone in `withoutHelpers` (`geographer.ts`). Never write a Line Color (`dlc`) on an axis name's label: the handheld freezes opening the file, so it goes on the axes (`nameColour`). A label hidden or deleted on its own is `page.hiddenLabels` (`label:f1`, `label:u1`, `label:p1`): `checkLabel` in `geographer.ts` reads it, `labelShown` in `geographer-write.ts` writes it. A card carries both of a page's surfaces. A function's Set Conditions go in `lhf`, `dlc` and `dfc`. A family is written with all 16 places, or the handheld never draws a list that grows. `picture.ts` writes a picture as a 565 BMP, the only kind the handheld draws; a Data & Statistics one is `<dg:Image>` straight after `DG_GRAPH`. Export through `exportDocument` (async), which converts a JPEG first; `exportTns` can't.
- `datagrapher.ts` writes Data & Statistics cards: `layout` says which axis holds the plotted list (`Primary…`) and which splits it (`SplitNominal`). Categories written as galileo 1, or a split histogram without `<dg:Histogram>`, freeze the handheld. `ownWorking` in `sym.ts` says which dotted names (`stat.`, `tvm.`, `run1.`) are the handheld's own. A problem's lists come from `listVars` in `sym.ts`, and `listDigits` keeps their 14 digits.
- **Graphs & Geometry Settings** are one set a document on the handheld (`gg_ddig`, `gg_graphang`, `gg_geomang` in `Document.xml`): `pagesSettings` in `export.ts` picks them and `ggSettings` in `import.ts` reads them. Always write all three, or the handheld uses whatever it had last.

### A connected handheld: `link/`

A TI-Nspire on a USB cable, through WebUSB (Chromium only), ported from libnspire (see NOTICE.md):
- `wire.ts`: the bytes. The CX II's NNSE messages wrap NavNet packets; the original CX sends NavNet bare. Pure and tested.
- `transport.ts`: one read loop per link (WebUSB reads can't be cancelled) that answers the CX II's handshake and acks and queues the packets. Checked on a real CX II: it offers its handshake only once per plug-in (about every 15 s until a host answers), then takes only the message numbered one after the last it took and silently ignores any other. So a reloaded page resyncs (a run of harmless probes; its acks give the number), and `manager.ts` keeps the number in `localStorage`.
- `navnet.ts`: a session and its services: list, read, write, copy, move, delete, folders, device info, and the screen. One request at a time, so a screen mirror and a transfer can never overlap: an add-on that polls the screen pauses while it moves a file.
- `screenshot.ts`: the screen's header and run-length decoding (pure, tested against libnspire's), as RGBA. A 16-bit CX II screen is RGB565 (checked on a real CX II).
- Also checked on a real CX II: a full-size message (1472 bytes) arrives with one byte of padding in its USB transfer, which `transport.ts` drops (kept, it spoiled the next message, so nothing was acknowledged and the screen took ~18 s); after the link has been idle a moment it often loses the next message, so a send goes again after 150 ms rather than 5 s. Just plugged in, before its handshake, it acknowledges every message but answers none, so the link waits for the handshake rather than send into it; and it has no USB serial number, so Chrome's permission for it lasts only until it's unplugged (it's picked again after a replug; a reload keeps it). Never `reset()` it: it drops off the bus and the browser's handle dies.
- `handheld.ts` opens the device; `manager.ts` keeps the one connection (it reopens one already allowed, after a reload); `handheld-panel.tsx` is the Handheld dialog. `transport.ts` keeps counters and a short event log (`stats`), which Handheld Extended's diagnostics show and copy.
- An add-on reaches the link through the `handheld` permission (`HandheldApi` in `addons/api.ts`, given in `propsFor`), never by importing `manager.ts`.
- A document opened from the handheld lives in `My Documents/Handheld/…` with its record's `calc` path, and Save writes it back (`saveToHandheld` in `cas-app.tsx`).
- `seen.ts`: what the handheld's file was when both sides last matched (`calcSeen` on a record). `changedThere` reads the file back before every overwrite: never write to the handheld without it. Rename, move and delete there only through `renameOnHandheld` and `deleteOnHandheld` (`files/store.ts`), so linked records follow.
- `fake-calc.ts` is a simulated CX II for tests. It was written from the same reading of libnspire, so it can't stand in for a real calculator: check changes on a real one.

### Add-ons: `addons/`

Optional extras beyond the handheld. Each add-on's code is a chunk of its own, downloaded, kept offline and loaded only once the student installs it from Add-ons (Browse add-ons, the + after the add-on icons).

| File | What it is |
|---|---|
| `api.ts` | **The contract**: the `Permission`s an add-on can declare and the `AddonProps` the shell lends it (`AgentHost`, `DocBinding`, `DocActions`, `DocInfo`, `HandheldApi`, its `panel`/`page` surface (and with `bar`, a floating bar of its own: `AddonBar` in `addons/kit/bar.tsx`, with `AddonGlow` round the window while it works the calculator), and with `calculator` `watchKeys`, each key as it's pressed (a menu click as the keys that do the same, `clickAsKeys` in `menus/menu.tsx`), which Lessons records, and `watchMenu`: the menu's moves and picks, where a watcher may take a pick so it isn't run, as Key Coach does only while its panel is open). The shell passes only what the permissions grant (`propsFor` in `cas-app.tsx`). Add-ons are first-party and run in the page, so `network` and `webmcp` are declarations shown to the student and checked in review, not enforced. |
| `registry.ts` | **The one file for every add-on.** `ADDONS`: each add-on's store listing (name, author, category from `CATEGORIES`, tagline, description, `featured`, optional `stats`; its icon and colour are `marks.ts`'s under the same id), permissions with a reason each, hosts, the browser data it keeps (deleted on removal if the student asks), whether Press-to-Test switches it off, the link it opens (`link`, a `#` prefix such as Lessons' `#L=`: a student without it is told to install it), and `load()`. `installed()` is the `addons` pref; a student with an `ai` pref from before Add-ons keeps the assistant. `install`/`uninstall` tell the service worker (`cacheAddons` in `src/offline.ts`). |
| `marks.ts`, `addon-icon.tsx` | **Every add-on's icon:** a flat key in the add-on's own colour (`hue`, at least 4:1 for its white glyph; `marks.test.ts` checks) with a glyph drawn for Axiom on a 24-unit grid, as the handheld's Home screen draws its apps. Plain data, so the banner and screenshot scripts import the same file; `AddonIcon` draws it everywhere in the app (the store, the page's add-on buttons, `AddonPanel`'s header, What's new). |
| `addons-panel.tsx` | The store, laid out like an app store: shelves down the side (Discover, Installed, Liked, then each category that has add-ons), search, a Featured spotlight (the banner whole, its name and button on a strip under it, a tab per featured add-on), cards led by the add-on's icon with "by author" and Open, and each add-on's page (its banner, a row of facts, captioned screenshots, description, features, permissions, Good to know, Remove). Likes stay in this browser (`addonLikes` pref); install and like counts show only when `stats` has them, since nothing counts them (no server). Hidden in Press-to-Test. |

An add-on's entry is `features/cas/addons/<id>/addon.tsx`, whose default export is its root component. Its side panel is `AddonPanel` (`addons/kit/panel.tsx`, on `FloatingPanel`, which the Assistant's panel uses too): several can be open at once, each dragged by its header and resized from its edges (its body is a `@container`, so a layout can follow the width; `maxWidth` caps one that doesn't read better wider), and Minimise shrinks one into a tab along the bottom edge (the shell's `surfaces` keeps it as `"min"`, which the add-on still sees as `"panel"`; `PanelWindow` tells the panel, and the panel tells the shell how much room to keep free on the right: none once it's dragged away from the edge, where it snaps back when let go near it). A tip the student can put away for good is a `PanelHint` (its id goes in the `hintsDismissed` pref).

**Lessons** (`lessons/`): `lesson.ts` records keys into steps, tidied as they come (a typo and its del cancel, a menu closed unused leaves nothing, a pick becomes its own keys with its name in the caption, Home before the first page becomes the lesson's `start`, enter on a Calculator or Graphs page ends a step) and packs a lesson into its `#L=` link (frozen key table and dictionary: change neither); `player.ts` plays it, waiting for the calculator after each key, setting the start up as a new document (saving the student's unsaved work first) and replaying quickly to go back; `addon.tsx` is the panel (record, edit, list) and the player bar.

**Practice** (`practice/`): `questions.ts` makes questions from a seed; `mark.ts` decides whether an answer is in the form asked for (`formProblem`) and marks it with angles pinned to the question's unit; `review.ts` keeps missed questions whole in the `practiceReview` pref. After changing a maker or the marking, run `AXIOM_BENCH=1 npx vitest run features/cas/addons/practice/mark` (the real engine).

**Teacher Kit** (`teacher/`, the `#Q=` link): `quiz.ts` is the quiz and its link, a student's answer code and the fingerprint that ties them together (pure, tested; frozen dictionary); `student.tsx` is the student's draggable bar (no panel): a choice, an answer typed in its box or taken from the calculator, and working from any page (a question can require it); `capture.ts` writes a page or the whole document as lines (history, lists, a plot, a construction, notes, a graph, Python); `addon.tsx` is the panel (questions, print, the full link, Collect). A `PTT.quiz` test has no menu exit (`menus/doc-menus.ts`); when the quiz ends, `mergeTestFiles` (`files/store.ts`) moves what was made during it into My Documents instead of deleting it. The collect side marks choices exactly and maths answers with `sameAnswer` (`kit/check.ts`: right, wrong, or `null` for the teacher to read; it evaluates only what `markable` allows, so a new function a student may answer with goes in its list; a question's `unit`, or `angleOf` where it has none, pins the angle), flags prose and working for the teacher, and leaves every sent line there to read.

**Handheld Extended** (`handheld-extended/`, the `handheld` permission) works the calculator on the cable: `mirror.ts` polls its screen into a canvas (paused while a transfer holds the link) for saving, recording or projecting; `files-view.tsx` is the file manager; `preview.tsx` reads a `.tns` before it's opened; `sync-view.tsx` compares the copies that live on both sides, and `sync.ts` compares, sends and fetches (after a send, call `files.savedToHandheld` or `sentToHandheld`; `edited` or `calcPending` on a record means changes the handheld doesn't have: such a copy is never replaced; write a handheld's file to a record with `files.replaceBytes`, never `put` with new `bytes`); `tools-view.tsx` is backup, storage and the link's diagnostics; `logic.ts` is all of the above's arithmetic, pure and tested.

At build, `vite.config.ts` finds the chunk holding each `addon.tsx` and `scripts/precache.mjs` (`splitAddons`) lists what only it reaches apart from the core in `precache.json`; `public/sw.js` keeps the core plus the installed add-ons and deletes a removed one's files.

### Packs: `packs/` (the Packs add-on)

Third-party packs from GitHub repos, run sandboxed. They aren't on the store's shelves: the store has a **Packs tab** (`PacksShelf` in `addons/addons-panel.tsx`) with a switch, off by default; turning it on shows a safety warning first, then installs the hidden `PACKS` entry in `registry.ts`, so nothing of Packs downloads before that. There is no side panel: finding, installing and setting up packs all happens in that tab. `docs/packs.md` is the author's guide (repo layout, `pack.json`, the whole `axiom` API), and `docs/packs-example/` is a complete example repo (VCE Forms: Alt+Enter's Choose Form) that the runtime's tests run.

| File | What it is |
|---|---|
| `manifest.ts` | `axiom-store.json` (a repo's index: every pack with what the store shows, so a repo lists in one request) and `pack.json` checked, with a reason for anything wrong; a pack may not ask for a permission its index line doesn't show. `PACK_PERMISSIONS`: `entry`, `cas`, `read`, `keys`. |
| `fetch.ts` | GitHub straight from the browser (raw.githubusercontent.com and api.github.com send CORS): the index at the branch, then a pinned sha and each file at it, one at a time for the progress bar, with size caps. GitHub only for now. |
| `vm.ts` | One pack's script in QuickJS (wasm): no fetch, DOM, storage, timers or imports, a memory cap, and a deadline per call that stops a runaway loop for good. Every `axiom` call is a promise to the host. Runs in Node too, so it's tested with the real wasm. |
| `sandbox-worker.ts`, `sandbox.ts` | Every pack's VM in one worker off the page's thread, and the page's side of it. |
| `runtime.ts` | **The only place a pack meets the calculator**: publishes each pack's commands and keys to `extend` (the student's own keys win, `packKeys`), runs commands (`insert` ones are typed; the rest go to the script), and answers every `axiom` call after the permission check (`answer`). `cas.run` refuses anything that stores. |
| `store.ts` | IndexedDB `axiom-packs` (installed packs, each pack's own storage, the repos' listings) and the prefs (`packRepos`, `packsOff`, `packKeys`, `packSettings`), listed in the registry entry for removal. |
| `official.ts` | `OFFICIAL_REPOS`: repos the maintainer reviewed, each pinned to the commit read; changed only by PR. |
| `addon.tsx`, `live.ts` | The add-on: no panel; it runs the installed packs that are on while Packs is switched on, and publishes what the store's tab can do with them (`live.ts`). It also exports `PacksTab`, which the store's Packs tab loads from this chunk. |
| `packs-view.tsx`, `docs-view.tsx` | The tab's view (Installed: on/off, keys to change, settings, docs, console; Get packs: repos and install/update with progress); a pack's docs drawn as text only, no links or images. |

`scripts/precache.mjs` follows the files a chunk names in its code (the worker, its wasm), so QuickJS ships only with Packs.

### The assistant: `addons/ai/` (the Assistant add-on)

Loaded only through `addon.tsx`, the Assistant add-on's entry: it holds `useAssistant`, the panel, AI mode, the settings and WebMCP registration. Nothing outside `addons/ai/` imports from it except types and tests.

| File | What it is |
|---|---|
| `tools.ts` | **Every tool** an agent can call (read_page, look_at_screen, calculate, analyze_graph, construct_geometry, select, set_slider, run_menu, type_keys …). `select` stands in for a click (an object, a graph, a cell, a history entry, a Notes box) so `run_menu` with menu `context` reaches the ctrl-menu items. Tools act through `AgentHost`, which `cas-app.tsx` implements, and work the calculator the way a student would. A tool that returns a picture returns a `Picture`; `look_at_screen` always describes the screen in words (`describeScreen`), and its picture reaches the model in the tool result through the AI SDK's `toModelOutput` (Anthropic, OpenAI, Google) or as a following message (`vision.ts`), and WebMCP as MCP image content. |
| `webmcp.ts` | Registers every entry in `TOOLS` with `document.modelContext`. Adding a tool to `TOOLS` exposes it both to the in-app assistant and to browser agents through WebMCP. |
| `prompt.ts` | The fixed system prompt: when to act versus ask, TI syntax, and reply format. It holds no state so providers can cache it; `contextBlock` adds the current state to each message. |
| `agent.ts` | Model calls through the AI SDK (Anthropic, OpenAI, Google, OpenAI-compatible) using the student's key. Also defines the `ask_user` tool, the 40-step limit (the last step has no tools, and the reply is marked `limit` so the chat offers Continue), and the turn start the chat takes its Undo checkpoint at. |
| `modes.ts` | Solve, Exam, Guide and Check: each mode's tools (`allowedTools`, enforced through `streamText`'s `activeTools`) and its menu text. The mode goes in each message's context, not the prompt. |
| `screen/highlights.ts` (core) | The `highlight` tool's numbered rings on the student's work (an entry, a cell, a function or point, a Geometry object). They're shell state in `cas-app.tsx`: never saved, exported or undone, cleared each turn, and dropped once what they mark changes (`liveHighlights`). Drawn with `screen/flag.tsx`. |
| `citations.ts` | The reply's citations: the model writes `[cite: 1.1 entry 3]` (an entry, a cell, a function or point, a Geometry object, or a page) after a result it took from the calculator; the reply shows beUI's numbered `Citation` markers and a `Citations` list under it, and a click opens that page beside the chat with the thing ringed (`DocActions.cite`, through the highlights). One that points at nothing is dropped, never shown raw. Pure, tested. |
| `vision.ts` | Pictures for OpenAI-compatible services: `look_at_screen`'s picture follows its text result as a message (`injectScreens`), and `visionFetch` leaves pictures out for a model that can't read them, learning that the first time one is refused (`AiConfig.vision`). |
| `history.ts` | What earlier turns cost: before the latest message, old `<calculator_state>`, thinking and screenshots are dropped and long tool results cut. Pure, tested. |
| `page-links.ts` | Page names in replies ("1.2 Graphs") become links that open the page (`Markdown`'s `onPageLink`). Pure, tested. |
| `assistant.tsx` | The chat UI, on beUI's agent components: a turn's working is an `AgentActivity` with a `ToolResult` per tool call, the reply a `StreamingResponse`, `ask_user` an `ApprovalCard`, the composer a `PromptInput` (modes are also its `/` commands). Tool steps are grouped by `steps.ts`. `TOOL_ICONS`, `TOOL_VERBS` and `toolSubject` control how each tool call is shown. |
| `threads.ts`, `thread-list.tsx` | Chat threads in IndexedDB, each with its own document snapshot and, after a turn that changed the calculator, the checkpoint Undo changes goes back to (`DocBinding.checkpoint`/`rollback` in `cas-app.tsx`; the types are in `addons/api.ts`). |
| `ai-mode.tsx`, `ai-panel.tsx` | The full-page AI mode and the side drawer. |

## Recipes

**Add a page app.** Touch every one of these places, or the app half-works:
1. `state/document.ts`: add the page type, then add it to the `Page` union and `newPage`.
2. `cas-app.tsx`:
   - an `update(kind, fn)` setter like `setGeo`;
   - routing in `handleKey`, `pageTakesEsc`, the menu key and `runAction`;
   - the render branch;
   - the `addPage` and `newDoc` unions, the `/^add(...)$/` regex and its kinds map;
   - `PAGE_APPS`.
3. `menus/doc-menus.ts`: add the entry to the add-page list.
4. `files/home.tsx`: the app icon.
5. `addons/ai/tools.ts`: add the app to `KIND_NAMES`, `pageContent` and `APPS`; also update `AgentHost` if the tools need to change the page.
6. `addons/ai/assistant.tsx`: `APP_NAMES`.
7. `tns/import.ts` and `tns/export.ts`: either support the page or let it fall through as unsupported.

**Add a menu item.** Put it in the app's menu file at the handheld's position; if the handheld has an item you aren't building, add it with `off()`. Give it an `app(label, id)` and handle the id in `runAction`. If it needs input, open a wizard whose `build` string you handle in `wizardDone`. A context menu (ctrl then menu, the `ctxmenu` key) is built the same way: `calculatorContextMenu`, `graphsContextMenu`, `listsContextMenu`, `dataContextMenu`, `geometryContextMenu` and `notesContextMenu` are opened in `handleKey` (the assistant reaches them with `run_menu` menu `context`), and a page without one gets its normal menu.

**Add an AI tool.**
1. Add the tool to `TOOLS` in `addons/ai/tools.ts`: name, description, JSON schema and `run(args, host)`. Errors should say what to do next, and changes should be all or nothing.
2. Name it in `prompt.ts` (# Your tools, and wherever the model needs to know when to use it): `prompt.test.ts` fails until every tool is named there.
3. Give it an icon, a verb and a subject in `assistant.tsx`.

WebMCP picks it up automatically.

**Add an add-on.**
1. Put its code in `features/cas/addons/<id>/` with an `addon.tsx` whose default export takes `AddonProps` (`addons/api.ts`). Nothing in core may import it, or it ships to everyone.
2. Add its entry to `ADDONS` in `addons/registry.ts` with the same `id`: its store listing in our own words, its icon in `marks.ts` (a colour no other add-on has, and a glyph of a few shapes that reads at 16 px), screenshots as `features/cas/addons/<id>/screenshots/1.webp`, `2.webp` … (shown in that order: 1600 × 1000, a caption over the real app on the add-on's graph paper; add its states to `scripts/make-addon-shots.mjs`), a `features/cas/addons/<id>/banner.png` (1800 × 540, pure art: its key on graph paper in its colour, and one scene of what it does; the store prints its name and button under it, never over it; draw it in `scripts/make-banners.mjs`; without one, its key on the paper stands in), the fewest permissions it needs, each with a reason in plain words, its hosts if it uses the network, every storage key it keeps, and `blocked` for Press-to-Test.
3. If it needs something the shell doesn't lend yet, add it to `api.ts` behind a permission and to `propsFor` in `cas-app.tsx`.
4. Check `dist/precache.json` after `npm run build`: its files are under `addons.<id>`, not `files`.

**Add a pack** (a pack is not Axiom code: it lives in its own GitHub repo). Follow `docs/packs.md`; `docs/packs-example/` is one to copy. No pack ships with Axiom. To list a reviewed repo, add its `{ repo, sha }` to `OFFICIAL_REPOS` after reading that commit. Anything a pack needs from the calculator goes through `answer` in `runtime.ts`, behind a permission in `PACK_PERMISSIONS`, never by lending it more of the shell.

**Add a Calculator command.** Add the translation in `engine/translate.ts` and, if Giac's output differs, the formatting in `engine/format.ts` or `canonical.ts`. Then add the catalog entry in `catalog/commands.ts`, a menu item in `menus/calculator-menu.ts`, and a benchmark case with the handheld's answer.

## Conventions

- **Comments** explain why, in plain English, often by pointing to the handheld ("as the handheld does"). Each file opens with a short comment saying what it is.
- **Pure models and thin views.** Key and click handlers return a new page, or an effect for the shell to run, so they can be tested with vitest without a DOM.
- **React StrictMode is on.** State updaters run twice in development, so updaters must have no side effects. Side effects inside an updater are deferred (`setTimeout(() => onError(...))`), and undo recording guards against the double run.
- **UI components come from beUI** (https://beui.dev): add one with `npx shadcn@latest add https://beui.dev/r/<slug>.json`, answer **no** to overwriting `lib/utils.ts`, then fix what `npx tsc --noEmit` reports (the repo checks indexed access strictly). The copy is ours: mark changes with an `Axiom:` comment.
- **Styling.** Use Tailwind v4 with the theme in `src/index.css`. On the calculator screen use the `cas*` colours and `cqw` units; take hex values from `shared/lib/tokens.ts`.
- **Line endings.** Keep each file's existing line endings (the repo is LF).
- **Tests** sit beside the code (`*.test.ts`) for the pure logic; the browser is e2e's (below).

## End-to-end tests

`tests/*.e2e.ts` drive the real app in Chromium through [e2e](https://e2e.com), set up in `e2e.config.ts` (which runs `predev`'s two scripts, then starts Vite itself with Node on a free port, so it works on Windows too). They cover what only the browser can prove; the pure logic keeps its `*.test.ts` beside the code.

**Run only what your change touches.** A file costs about 5–15 s, the app boots once:

| You changed | Run |
|---|---|
| `engine/` (translate, format, canonical, evaluate, decimal), the keypad, `keys.ts`, the Calculator's menus and wizards | `npx e2e run tests/calculator.e2e.ts` |
| `state/document.ts`, page handling in `cas-app.tsx`, Graphs' entries and plot | `npx e2e run tests/pages.e2e.ts` |
| Setup, Document Settings, `screen/keypad-choice.tsx`, a preference that changes an answer | `npx e2e run tests/settings.e2e.ts` |
| What's new (`screen/changelog*`) | `npx e2e run tests/whats-new.e2e.ts` |
| the add-on store (`addons/addons-panel.tsx`, `registry.ts`, `marks.ts`) | `npx e2e run tests/addons.e2e.ts` |
| Lists & Spreadsheet (`lists/`), its undo and paste | `npx e2e run tests/lists.e2e.ts` |
| Data & Statistics (`data/`), its undo, and the Assistant's `configure_data_stats` | `npx e2e run tests/data.e2e.ts` |
| `.tns` import and export (`tns/`) | `npx e2e run tests/tns.e2e.ts` |
| `files/backup*`, `screen/backup-settings.tsx`, `backupAll` | `npx e2e run tests/backup.e2e.ts` |
| Python (`python/`) | `npx e2e run tests/python.e2e.ts` |
| Practice (`addons/practice/`) | `npx e2e run tests/practice.e2e.ts` |
| Teacher Kit (`addons/teacher/`), `addons/kit/check.ts` | `npx e2e run tests/teacher.e2e.ts` |
| `lib/hooks`, `lib/layers.ts`, beUI's modal, popover or tooltip | `npx e2e run tests/page-dialogs.e2e.ts` |
| `link/`, Handheld Extended, saving to the handheld | `npx e2e run tests/handheld.e2e.ts` |
| 3D Graphing (`graphs/view3d.ts`, `graph3d.tsx`) | `npx e2e run tests/graphs-3d.e2e.ts` |
| `screen/themes.ts`, `screen/layouts.tsx`, the page's header, where an add-on opens | `npx e2e run tests/themes.e2e.ts` |
| what's drawn on a Graphs page (`geometry-app.tsx`'s overlay, `graphMeasures`) | `npx e2e run tests/graph-drawings.e2e.ts` |
| an `agent.act` test or the model config | `npx e2e run tests/agent.e2e.ts` |
| the shell's shared parts, or you can't name what you touched | `npx e2e run --exclude-tag agent` (the product suite) |

One test while fixing it: `npx e2e run tests/calculator.e2e.ts:14` (the line its `test(` opens on). `npm run test:e2e` runs everything, model test included: run it when asked, before a release, or when the change reaches shared code you can't pin to one file.

**When a change needs a test.** Add one when the browser is the only place the behaviour shows and a wrong answer would ship silently:

| Change | Test |
|---|---|
| an answer: a command, a translation, a format, or a setting that changes how a number is written | yes — `calculator.e2e.ts`, or `settings.e2e.ts` for the setting's effect |
| a key, menu path, wizard or dialog a student presses | yes — the file for that area |
| a page type, adding or switching pages, opening and saving a document | yes — `pages.e2e.ts`, or a new file |
| a refusal a student can hit (Press-to-Test blocking a command, a file that won't open) | yes — the closest file |
| pure logic that has a `*.test.ts`, or copy, spacing, colour, animation | no — the vitest test covers the logic; look at the app for the rest |

- **Shape:** arrange → act → assert, one behaviour and one goal per test, its title naming the outcome, every `expect` at the end. Reuse `tests/helpers.ts` (`openCalculator`, `openGraphs`) instead of repeating setup, and name locators you use twice in a `const`.
- **Locators:** roles and accessible names, as the docs say. The live region `screen.getByRole('status')` holds the last result ("2+2. Result: 4") and page changes ("Page 1.2, Graphs"); menus are `menu`/`menuitem`, dialogs `dialog`. Keypad keys are in the group "Keypad" and their accessible names carry the ctrl/shift meaning ("plus; shift: integral"), so match those with a RegExp (`/^plus/`); e2e matches names exactly otherwise.
- **The model:** `agent.act('…')` takes a goal in words and lets a model work the screen. `e2e.config.ts` reads its endpoint from `LLM_BASE_URL` and its key from `LLM_API_KEY`, both in `.env` (copy `.env.example`; `.env` is never committed). There is no default endpoint, and none is needed for the rest: without `LLM_BASE_URL` every other test runs, and an `agent.*` step fails saying `LLM_BASE_URL` is missing. Model tests carry the `agent` tag (`--exclude-tag agent` leaves them out) because they need the key and cost tokens; a passing check after an `act` records it in `.e2e/cache/`, so later runs replay it with no model call.
- **Debugging:** read `.e2e/results/<test>/trace.md` first; `.e2e/` is the runner's output, never edit it. `--headed` watches a run, `--no-cache` rules out a stale replay.
- **Driving it live:** `.mcp.json` registers `npx e2e mcp` (and so does `opencode.json`), so coding agents can open the app, inspect the screen, try locators and record test lines before writing a test. Read `.agents/skills/e2e/SKILL.md` before writing or running any of it; it names the one reference (setup, writing-tests, agent, running, debugging, mcp, explore, bug-bash) each job needs.

## Design

Axiom's interface follows **`DESIGN.md`**: its principles for colour, type, layout and surfaces, the beUI components the UI is built from, how things move, and how they sound (cuelume's Bubble preset). Read it before changing anything a person sees, and run its audit loop before handing UI work back.
