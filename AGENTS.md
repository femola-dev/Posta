# Posta — agent guide

Posta is a small, local editor for on-brand Instagram slides (see `PRD.md`, `TECH_SCOPE.md`, `CHANGELOG.md`).

## Toolcraft is forked

Posta started as a generated Toolcraft app. On 2026-10-13 the owner chose to **fork** it: `src/toolcraft/` is now our own code (MIT, see `LICENSE.md` / `NOTICE.md`) and may be edited freely. There is no integrity manifest, protected-file list, acceptance matrix, evidence reporter, worklog gate or performance gate any more. `docs/toolcraft-reference/` holds the original Toolcraft docs as **reference only**; its rules are not binding.

Prefer reusing the runtime and UI kit where they fit. When they don't, change them (or write Posta-specific code) rather than working around them. Keep changes to `src/toolcraft/` small and commented with why Posta needed them.

## Layout

- `src/posta/` — Posta domain code: slide model, text boxes, renderer (`render-slide.ts`), media decoding, fonts, versions. Framework-independent where possible.
- `src/app/` — wiring into the runtime: schema (`app-schema.ts`, `posta-controls.ts`), canvas (`PostaCanvas.tsx`), custom panel controls, panel actions, composition.
- `src/toolcraft/` — forked runtime and UI kit.
- `e2e/` — plain Playwright browser tests; `e2e/fixtures/` holds media fixtures.
- `tools/archive-build.mjs` — freezes a release into `public/builds/v<N>/`.

## Commands

- `npm run dev` — dev server on http://localhost:3002
- `npm run typecheck`, `npm test` (Vitest), `npm run test:e2e` (Playwright), `npm run build`
- `npm run version:archive` — freeze the newest version (see `CHANGELOG.md`)
- `npm run build:deploy` — the build Cloudflare deploys: the latest app only (no `public/builds`), with the version menu as a read-only release history

## Deploying

GitHub holds every version: `public/builds/` (the frozen copies) is committed. Cloudflare serves only the latest build, as a Worker with static assets (`wrangler.jsonc`: `./dist`, single-page app):

- Cloudflare Workers project `posta` connected to `femola-dev/Posta`, branch `main`.
- Build command `npm run build:deploy`; deploy command `npx wrangler deploy`. Node comes from `.node-version` (22).
- Every push to `main` deploys the latest version. From this Mac instead: `npm run build:deploy && npx wrangler deploy`.

`VITE_POSTA_DEPLOY=1` (set by `build:deploy`) is the only difference from a local build: frozen copies aren't shipped, so the version menu doesn't link to them and old `/builds/…` URLs open the current app. Saved work lives in each visitor's browser, so the deployed site starts empty on a new device.

## Working rules

- One renderer: preview, image export and every video frame go through `renderSlide`, so preview = export.
- Versions: a major release is a whole number (3, 4), a minor one a decimal (3.1, 3.2); the rules are under "Versioning" in `CHANGELOG.md`. Major means saved work no longer opens in full, or the app works differently enough to relearn. Everything else is minor. After user-visible changes, propose the number those rules give and let the owner confirm it before the session ends, then follow the release steps in `CHANGELOG.md`.
- Commit only when the owner asks.
