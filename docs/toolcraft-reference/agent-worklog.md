# Toolcraft App Agent Worklog

## Status

Mode: product

Active change: posta-version-menu

Posta is a local editor for on-brand Instagram carousel slides. Product requirements live in `PRD.md`; the stack decision lives in `TECH_SCOPE.md`.

## Decision Trail

### Iteration 1 — First product version

- Change ID: posta-mvp-1
- Request: "Okay good, can we build out the first version now." (follows the scoped plan in `TECH_SCOPE.md`; earlier answers: music is added in the Instagram app, footage is MP4, fonts are licensed and known to work).
- Task type: first product delivery (new multi-capability product; substantial work).
- User-visible result: upload brand fonts, logo and colors once; add photo or video slides in order, each with headline, body, text position/alignment/color, shade, fit and position, clip start and a logo toggle; preview with Instagram crop/safe-zone guides; play video slides on the timeline; export the current slide as JPG/PNG (photo) or silent MP4 (video); Match clip length and Check carousel tools.
- Source/reference checked: `PRD.md` (user-attached), `TECH_SCOPE.md`, Toolcraft example `neon-iceberg` for acceptance and export wiring.
- Reference inputs: none. No visual or motion reference was supplied (`referenceInputs: []`).
- Docs/contracts read: `AGENTS.md`, `workflow.md`, `core/runtime-boundary.md`, `assembly-workflow.md`, `core/control-selection.md`, `core/layout.md`, `core/media-upload.md`, `core/setup-export.md`, `core/timeline-animation.md`, `core/performance.md`, `schema-reference.md`, `component-rules.md`, `decision-contract.md`, `renderer-technique.md`.
- Contract rules applied: `runtime-shell-required`, `canvas-no-app-ui`, `interaction-surface-ownership`, `layers-enable-only-when-needed`, `timeline-mode-choice`, `output-export-required`, `controls-section-inventory-required`, `renderer-technique-inventory`, `persistence-policy-explicit`, plus the product export boundary (no Mediabunny, encoders or product downloads) and the native-host boundary (no `<video>`).
- View interaction intent: `non-spatial` — slides are flat 2D compositions with no 3D scene or model.
- Interaction ownership: every operation is panel-owned (slide list, current slide, text, colors, fonts, logo). Canvas editing handles were rejected for v1 so the canvas shows only the post being designed.
- Decision: Toolcraft app with one shared Canvas 2D `renderSlide` for live preview, image export and every video frame. Video input uses a product MP4/MOV demuxer plus WebCodecs `VideoDecoder`; export uses the runtime's image and video modules (one slide per export).
- Alternatives rejected:
  - `<video>` elements: the product boundary rejects `<video>` hosts and `document.createElement`.
  - mp4box: its type graph overflows the code-health checker; replaced by a 300-line demuxer for non-fragmented MP4/MOV with H.264/HEVC.
  - Mediabunny in product code and a product batch-export/zip button: both are forbidden runtime export mechanics; each slide is exported with the runtime buttons instead.
  - Toolcraft `fontPicker`: its catalog is Google Fonts loaded from a CDN, but brand fonts are local files; fonts use file-mode `fileDrop` plus `FontFace`.
  - Layers module: not requested; each slide is a fixed media + text + logo composition.
- State/output mapping:
  - `slides.media` (file `fileDrop`, collection-actions) owns slide order; its per-file `itemControls` hold each slide's headline, body, text position/align/color, shade, fit, zoom, position (vector), clip start and logo toggle.
  - `slides.active` selects the slide drawn on the canvas and exported; `slides.margin`, `slides.guides` and `slides.tools` act on the carousel. The collection-actions upload variant has no per-item reorder or delete, so `slides.tools` adds Move earlier / Move later / Delete slide (runtime `media.reorder` / `media.delete`, undoable; the current slide follows the moved slide), plus Match clip length and Check carousel.
  - Position (vector) pans media within its overflow in screen direction (+x right, +y down). Zoom (100-300%) creates overflow on both axes so the slide can be framed freely. The vector proof tracks the photo fixture's yellow center square on `[data-posta-canvas]` at 160% zoom.
  - `type.*` (font files, sizes, spacing, case), `colors.*` and `logo.*` are the brand kit; text colors reference brand colors so edits update every slide.
  - The timeline time drives the video frame (`clip start + time`); timeline duration is the video slide's length.
- Verification: typecheck and code health pass; Posta unit tests (demuxer on H.264, HEVC and rotated fixtures; wrapping; placement; slide model) and the Toolcraft acceptance/performance meta-tests pass; manual in-app browser checks of photo, H.264 and HEVC slides, brand font upload and rejection, logo, guides, playback and the carousel tools; `npm run verify:delivery` passed on 2026-10-12 (docs, code health, typecheck, build, 725 Vitest tests, 25/25 browser acceptance tests, no measured performance).
- Risks: iPhone rotation untested on real footage; HDR without tone mapping; one-slide-at-a-time export; Instagram limits unverified; three framework script tests fail on a fresh scaffold too (they assume pnpm or a framework fixture), independent of Posta.

### Iteration 2 — Version menu

- Change ID: posta-version-menu
- Request: "can we have a drop down button at the top left hand corner of this build with the build number version 1." Follow-up answers: panel title "posta v1"; version control directly under it; picking an older version opens that old app build.
- Task type: later edit (schema/product behavior, Tier 2).
- User-visible result: the panel title reads "Posta v1"; a Version section (first product section after Settings) has an Open build control with v1 and Latest. On the latest build both report that it is already open; in a frozen copy, Latest returns to the latest build and older version buttons open their copies.
- Source/reference checked: the user's message and follow-up answers; `src/toolcraft/runtime` schema types for the panel title, toolbar and actions control.
- Reference inputs: none.
- Docs/contracts read: `workflow.md`, `core/runtime-boundary.md`, `assembly-workflow.md`, `core/control-selection.md`, `core/layout.md`, `custom-controls.md`, `custom-control-visuals.md`, `component-rules.md`.
- Contract rules applied: `canvas-no-app-ui`, `runtime-shell-required`, `interaction-surface-ownership`, `controls-section-inventory-required`, built-in before custom control.
- View interaction intent: unchanged, `non-spatial`.
- Interaction ownership: `version-builds` is a panel command; the canvas alternative was rejected because the canvas holds only the post.
- Decision: a built-in `actions` control (`version.builds`) handled in `onPanelAction`. Each release is frozen by `npm run version:archive` (`tools/archive-build.mjs`) into `public/builds/v<N>/`. Frozen builds open on `127.0.0.1` and the latest on `localhost`, so they keep separate saved data. `src/posta/versions.ts` is the release list; `versions.test.ts` keeps the title and buttons in sync with it.
- Alternatives rejected: a top-left canvas menu (`canvas-no-app-ui`; no runtime slot; signed host files); a clickable panel title (runtime-owned plain string); a custom dropdown control (custom-control coverage requires runtime state and product output; switching builds has neither); a `select` (would persist a build choice in settings). The built-in actions control turns into a dropdown above four rows.
- State/output mapping: `version.builds` owns no state value. Its actions navigate the page (`src/posta/build-navigation.ts`) or report feedback; slide output is unchanged.
- Verification: `src/posta/versions.test.ts`, app Vitest suites, typecheck and `ai:check` pass; Playwright `e2e/product-version.spec.ts` and the carousel tools test pass; manual in-app browser checks (latest build feedback; frozen v1 loads, a reload stays frozen, Latest returns to `localhost`). `npm run test:feature -- version.builds` could not start because its preflight rejects the user's unrelated `~/node_modules` folder, so the same spec ran through Playwright directly with protected evidence.
- Risks: frozen builds start with an empty brand kit on `127.0.0.1` (separate storage by design); each archive adds about 5 MB; on the dev server `/builds/v<N>/` relies on the `index.html` redirect in `returnToArchivedBuild`.

## Decisions

### Renderer

- Decision: Canvas 2D custom renderer (`src/posta/render-slide.ts`) shared by `scene.canvasContent` and `scene.rasterFrameRenderer`; pipeline `posta-canvas2d-v1` with `source-decode`, `text-layout`, `preview` (composite) and `export` passes.
- Reason: preview must equal export, and Instagram accepts only raster JPG/MP4.
- Evidence: unit tests for wrapping, media placement and the slide model; browser checks of photo, H.264 and HEVC slides.
- Note: video frames are streamed by the WebCodecs decoder opened in `source-decode`; the per-frame preview work is modeled as the `preview` composite because Toolcraft forbids frame-frequency decode passes.

### View Interaction

- Decision: `non-spatial`.
- Reason: no three-dimensional scene or model.
- Evidence: `appProductReadiness.viewInteraction`.

### Interaction Ownership

- Decision: all operations live in the panel.
- Reason: canvas handles would cover the post being designed; the PRD keeps v1 small.
- Evidence: `appProductReadiness.interactionOwnership`.

### Timeline

- Decision: playback timeline, default 8 s, no keyframes. Video time is `clip start + getToolcraftTimelinePlaybackTime(...)`, so with loop on the end of the cycle shows the clip start it restarts from (the loop seam), and with loop off the last instant holds the clip's final frame.
- Reason: video slides play over time and video export requires the timeline; animated text is P1.
- Evidence: `timelineModule({ mode: "playback", defaultDurationSeconds: 8 })`; browser timeline proof (scrub, rendered frame, loop before and after a duration edit, pause/resume) on the H.264 fixture.

### Layers

- Decision: no Layers module.
- Reason: no layer workflow was requested; each slide is a fixed composition.
- Evidence: schema modules.

### Controls

- Decision: sections Slides, Carousel, Font files, Type styles, Brand colors, Logo, Logo size. Upload controls sit in their own sections because the runtime splits standalone controls out of mixed sections.
- Reason: section boundaries follow user tasks and reset scope.
- Evidence: `appControlSectionInventory` with `workflowStage` splits for slides, typography and logo.

### Export

- Decision: image export (default) plus video export, requested in the PRD attached to the user's first message ("Export videos and images"). Video is silent because the user adds music in the Instagram app.
- Reason: photo slides post as JPG and video slides as MP4.
- Evidence: `productReadiness.exportIntent.video` quotes `PRD.md:12`. The runtime falls back to WebM where H.264 is unavailable; Check carousel warns about that. Browser proof decodes PNG 2K / JPG 4K / PNG 8K photo exports pixel-exactly and an MP4 video export (1080x1350, 1 s, 30 FPS, changing clip frames). Hardware H.264 encoding is not bit-identical between runs, so the finite/Infinity frame-parity check compares two WebM exports.

### Performance

- Decision: workload envelope is the image export edge (2K/4K/8K); preview cost is constant per frame.
- Reason: one slide and a few draws per frame.
- Evidence: `assessToolcraftRenderPlan` returns no errors. Measured performance was not run (not requested).

Canonical control values and selected-entity isolation must follow runtime representations and the declared selection owner. Render-scale-enabled products record functional `renderScaleCoverage`; prose never substitutes for asserted backing-quality proof.

## Evidence

- Source reviewed: `PRD.md`, `TECH_SCOPE.md`, local Toolcraft docs, the `neon-iceberg` example app.
- Contract applied: product boundary (no `<video>`, no Mediabunny, no product downloads), export intent evidence, standalone section split, renderer pipeline invalidation rules.

## Verification

Verification tier: Tier 4
Reason: first product delivery of a new app with a custom renderer, media upload, timeline and export.
Run: `npm run typecheck`, `node scripts/check-toolcraft-code-health.mjs`, product Vitest suites, manual browser checks in the in-app browser (photo, H.264 and HEVC slides, brand font upload and rejection, logo, guides, playback, Match clip length, Check carousel), then `npm run verify:delivery`.
Skip: measured performance (`verify:perf`), which needs an explicit request.

## Risks

- Risk: iPhone rotation metadata is handled from the track matrix and covered by a generated fixture, but not yet tested with real iPhone footage.
- Risk: HDR clips are drawn without tone mapping.
- Risk: export is one slide at a time with the runtime file name; slide order on the phone is the order slides are tapped in Instagram.
- Risk: slide reorder is button-based (Move earlier/later) because the per-file settings upload variant has no drag reorder.
- Risk: fragmented MP4 (rare for phone footage) and codecs other than H.264/HEVC are rejected with a re-export hint.
- Risk: Instagram limits in `src/posta/constraints.ts` are unverified (last verified 2026-10-12 from memory).
