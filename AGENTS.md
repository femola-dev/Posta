# Posta — agent guide

Posta is a small, local editor for on-brand Instagram slides (see `PRD.md`, `TECH_SCOPE.md`, `CHANGELOG.md`).

## Toolcraft is forked

Posta started as a generated Toolcraft app. On 2026-10-13 the owner chose to **fork** it: `src/toolcraft/` is now our own code (MIT, see `LICENSE.md` / `NOTICE.md`) and may be edited freely. There is no integrity manifest, protected-file list, acceptance matrix, evidence reporter, worklog gate or performance gate any more. `docs/toolcraft-reference/` holds the original Toolcraft docs as **reference only**; its rules are not binding.

Prefer reusing the runtime and UI kit where they fit. When they don't, change them (or write Posta-specific code) rather than working around them. Keep changes to `src/toolcraft/` small and commented with why Posta needed them.

## Layout

- `index.html` + `src/landing/` — the landing page at `/` (plain HTML, CSS and TypeScript, no React; Figma frame 143:123), set in Standard like the editor, with a light / dark switch that writes the editor's own theme setting (`appearance.theme.v1`), so the editor opens in the mode picked there; a hashed inline head script in `index.html` applies it before the first paint (its hash is in `public/_headers`, checked by `src/landing/landing-theme.test.ts`). It isn't behind the desktop-only gate, so it works on phones. Its ring cards show eight sample posts made and exported in Posta (`src/landing/assets/posts/`, 420 px JPEGs, repeated around the ring); swap a card's `<img>` to change it. `src/landing/assets/og-image.png` is the link-preview image (the deploy build copies it to `/og-image.png`); `src/assets/favicon.svg` is both pages' favicon.
- `app/index.html` — the editor, at `/app/`. A frozen copy keeps its editor at the root of `/builds/v<N>/` (no landing page).
- Project safety: `src/posta/project-file.ts` writes Blob-part archives and reads file slices; `backup-status.ts` tracks copies; `storage-space.ts` checks quota before imports. `project-limits.ts` sets a 500 MB limit for the complete project (including media, fonts and workspace metadata); uploads share that budget and project files are checked before parsing or expanding. `src/app/project-transfer.ts` connects these to the live workspace and IndexedDB. `src/posta/project-file-save.ts` owns confirmed manual writes; `src/app/project-save-target.ts` remembers the device-only handle.
- `src/posta/` — Posta domain code: slide model, text boxes, renderer (`render-slide.ts`), media decoding, fonts, versions. Framework-independent where possible.
- Storage cleanup preserves all library assets, including unplaced media. Only explicit cleanup clears Undo/Redo to release deleted files; repository ownership and durable workspace refs protect other tabs and failed saves. Large-file hashing and compressed project entries use bounded slices and module workers.
- `src/app/` — wiring into the runtime: schema (`app-schema.ts`, `posta-controls.ts`), canvas (`PostaCanvas.tsx`), custom panel controls, panel actions, composition.
- `src/toolcraft/` — forked runtime and UI kit.
- `e2e/` — plain Playwright browser tests; `e2e/fixtures/` holds media fixtures.
- `tools/archive-build.mjs` — freezes a release into `public/builds/v<N>/`; `tools/release.mjs` wraps it.
- `src/posta/__fixtures__/` — workspaces saved by older versions, for the migration tests.

## Commands

- `npm run dev` — dev server on http://localhost:3002 (landing page; the editor is http://localhost:3002/app/)
- `npm run typecheck`, `npm test` (Vitest), `npm run test:e2e` (Playwright, Chromium), `npm run test:e2e:safari` (the same tests in WebKit, Safari's engine), `npm run build`
- `npm run lint` (ESLint: typescript-eslint and the Rules of Hooks)
- `npm run version:archive` — freeze the newest version (see `CHANGELOG.md`)
- `npm run release` — checks the newest version has a `CHANGELOG.md` entry, freezes it and prints the remaining steps
- `npm run build:deploy` — the build Cloudflare deploys: the latest app only (no `public/builds`)

## Deploying

GitHub holds every version: `public/builds/` (the frozen copies) is committed. Cloudflare serves only the latest build, as a Worker with static assets (`wrangler.jsonc`: `./dist`, single-page app):

- Cloudflare Workers project `posta` connected to `femola-dev/Posta`, branch `main`.
- Build command `npm run build:deploy`; deploy command `npx wrangler deploy`. Node comes from `.node-version` (22).
- Every push to `main` deploys the latest version. From this Mac instead: `npm run build:deploy && npx wrangler deploy`.

`build:deploy` runs `npm test` first, so a failing unit test stops the deploy. `VITE_POSTA_DEPLOY=1` (set by `build:deploy`) is the only difference from a local build: frozen copies aren't shipped (public/ isn't copied; only `public/_headers` is), so old `/builds/…` URLs open the current app. Saved work lives in each visitor's browser, so the deployed site starts empty on a new device. Save (⌘S / Ctrl+S) picks an editable `.posta` file once in browsers with a save-file picker, then overwrites that file on later manual saves. The handle is remembered on this device; Save as… chooses another destination. Saved status changes only after the file write closes successfully. Download a copy is available in every browser, but normal downloads cannot report whether the browser's save dialog was accepted, so they never mark the project saved. Open project (⌘O / Ctrl+O, or a project-file drop) checks it, offers to save the current work, then replaces this browser's workspace and clears the previous disk destination. Project files include uploaded media, logos, fonts and work settings; installed font files stay on the device. See `src/posta/project-file.ts` (ZIP formats 1 and 2), `src/app/project-transfer.ts` (live backup / IndexedDB restore) and `docs/storage-redesign.md` (phase 1).

`public/_headers` sets the deployed site's response headers: a Content-Security-Policy plus `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. A new external host (an API, a CDN) must be added to its `connect-src`. `npm run preview` sends the same headers (vite.config.ts), so check a CSP change there; `npm run dev` doesn't.

CI (`.github/workflows/ci.yml`) runs lint, typecheck and unit tests on Linux on every push and pull request to `main`. It must stay free: the repo is private, so don't add macOS runners or browser suites to CI; run `npm run test:e2e` and `npm run test:e2e:safari` locally before each release.

## Privacy

Posta has no server and no accounts: slides, media, logos and fonts stay in the visitor's browser. One feature reaches another site: **converting an unsupported video** downloads the ffmpeg core from jsDelivr (`cdn.jsdelivr.net`); the video itself never leaves the browser. Icons (Insert > Icons) are Phosphor's, bundled from `@phosphor-icons/core` and searched on the device (`src/posta/phosphor.ts`).

## Browser support

Posta has to work the same in Chrome, Brave, Edge, Dia, Arc and Safari (and Firefox). They differ in ways that broke features before, so:

- **Installed fonts** are drawn from their file bytes (`FontData.blob()`), not by name: Brave blocks `local()` for almost every font and Safari for every font the user installed. The bytes of faces in use are kept in IndexedDB for fast reloads (listing fonts takes ~12 s in Chrome, over a minute in Brave). Safari and Firefox can't list installed fonts at all; the font menu offers to upload the font files instead. Font permission is per site: localhost being allowed says nothing about the deployed site.
- **Video** a browser can't decode (H.264 4:2:2 10-bit stock footage in Dia and Safari) is converted once on import with ffmpeg.wasm (`src/posta/clip-convert.ts`, core loaded from jsDelivr), never refused. Only `ClipUnsupportedError` triggers it.
- **Focus**: Safari doesn't focus a clicked button, so keyboard handlers that a click should enable (Escape on popovers, Cmd+A/Delete after a slide label) can't rely on focus alone.
- Run `npm run test:e2e:safari` after changes that touch input, media or fonts.

## Working rules

- Frozen builds open locally on their own origin, `v<N>.localhost` with dots as dashes, such as `v0-3-9-0.localhost` (versions.ts), so each keeps its own localStorage and IndexedDB, apart from the latest build (localhost or 127.0.0.1).
- One renderer: preview, image export and every video frame go through `renderSlide`, so preview = export.
- Where work is saved: the workspace (slides, text, layout, canvas view) is in IndexedDB `posta-workspace` (`src/posta/workspace-storage.ts`, loaded before the app renders; older saves in localStorage move over on first open), media bytes in IndexedDB `toolcraft-binary-assets`, small settings (ruler guides, font cache) in localStorage. Browser tests read and rewrite the workspace with `readSavedWorkspace` / `editSavedWorkspace` (e2e/posta-test-helpers.ts), not localStorage.
- Saved work: a change to what is saved bumps `postaDataVersion` (slide-model.ts) and adds its upgrade to `src/posta/deck-migrations.ts`, with a fixture test.
- Versions: Posta hasn't launched, so every release is 0.MAJOR.MINOR.FIX (0.4.3.0); launch will be 1.0.0.0, and only the owner moves the first number. The rules are under "Versioning" in `CHANGELOG.md`. Major (0.5.0.0) means saved work no longer opens in full, or the app works differently enough to relearn; a fix (0.4.3.1) is bug fixes only; everything else is minor (0.4.4.0). After user-visible changes, propose the number those rules give and let the owner confirm it before the session ends, then follow the release steps in `CHANGELOG.md`.
- Commit only when the owner asks.
