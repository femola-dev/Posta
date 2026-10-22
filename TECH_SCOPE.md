# Posta: MVP Tech Stack & Build Scope

*Companion to [PRD.md](PRD.md). Written 2026-10-12, before anything was built.*

> **Historical document.** This is the plan Posta started from. Several of its constraints no longer hold. As of 2026-10-17:
>
> - **Toolcraft is forked.** `src/toolcraft/` is Posta's own code and may be edited (see `AGENTS.md`). The bans described below (no `mediabunny`, `<video>` or `document.createElement` in product code, no product downloads) and the integrity manifest are gone.
> - **Video decoding uses Mediabunny** (`src/posta/clip-decoder.ts`) with WebCodecs. The hand-written `src/posta/mp4-demux.ts` mentioned below no longer exists. Clips a browser can't decode are converted once with ffmpeg.wasm (`src/posta/clip-convert.ts`).
> - **Several slides export at once.** Export GIF saves every selected slide as one GIF; exporting all slides as numbered files is no longer blocked by the framework.
> - **Saved work** is versioned (`postaDataVersion`, `src/posta/deck-migrations.ts`). It stays in the browser: project files (Download / Open project) were removed in 0.4.4.0 to be redesigned (`docs/project-backup-log.md`).
>
> For how Posta works today, read `AGENTS.md` and `CHANGELOG.md`.

**Bottom line:** build Posta as a **Toolcraft app** (`@pixel-point/toolcraft`). The starter already covers most of the PRD's recommended stack: React + Vite + TypeScript, Mediabunny for H.264 MP4 encoding, a Canvas2D renderer that preview and export share, local persistence, and an export UI. Posta's own code fills **four gaps** that Toolcraft doesn't cover: a multi-slide carousel, video as a source layer, brand fonts loaded from local files, and an Instagram-safe batch export. Video slides export silent (music is added in Instagram), so the starter's video encoder is used unchanged. Toolcraft is a strict, signed framework at version 0.0.x, so M0 has to show it can accept those four gaps before any feature work begins.

---

## M0 outcome (2026-10-12, first version built)

The fit checks from §5 came out like this, and the build followed the "keep Toolcraft" path:

| Check | Result | What we did |
|---|---|---|
| a. Font and video files upload through file mode and survive reload | ✅ Pass | `fileDrop` file mode for slides, fonts and logo; runtime IndexedDB holds the bytes |
| b. Renderer can draw a decoded video frame in preview and export | ⚠️ Not as planned | Toolcraft bans `mediabunny`, `<video>` and `document.createElement` in product code. Posta ships its own small MP4/MOV demuxer (`src/posta/mp4-demux.ts`) plus WebCodecs `VideoDecoder` (`src/posta/clip-decoder.ts`). This gives frame-accurate decoding for H.264 and HEVC |
| c. Timeline duration can follow the slide | ✅ With a button | **Match clip length** sets the timeline to the clip; the user can also edit it |
| d. Product action downloads N numbered files or a zip | ❌ Blocked | Toolcraft forbids product downloads. Export is **one slide at a time** with the built-in Export JPG/PNG and Export MP4 buttons (Option A) |
| e. WebM fallback can be blocked | ⚠️ Warn only | The runtime owns format choice; MP4 is the default, and **Check carousel** warns when the browser can't encode H.264 |
| f. Contract checks pass | ✅ | Typecheck, code health, all Vitest suites and all product browser specs pass; 3 framework script tests fail identically on a fresh scaffold (they assume `pnpm`) |

Also learned:
- The per-file-settings upload variant has no drag reorder or middle delete, so the Carousel section has **Move earlier / Move later / Delete slide** buttons.
- Toolcraft's `fontPicker` only offers Google Fonts, so brand fonts are file uploads loaded with `FontFace`. A font the browser rejects is reported by **Check carousel** and blocks export rather than falling back silently.
- Audio is not in the export path (music is added in Instagram, as decided).

---

## 1. What `npx @pixel-point/toolcraft create` actually gives us

I inspected the published package (v0.0.26, MIT) rather than relying on its marketing copy.

| Area | What the starter ships | Fit for Posta |
|---|---|---|
| Framework | React 19.2, Vite 8, TypeScript 6, Tailwind 4, TanStack Router, Base UI, Phosphor/Lucide icons | ✅ Matches the PRD's "Vite + React + TS, local-first web app" |
| Video encoding | **Mediabunny 1.52.2**, WebCodecs. Prefers H.264 `.mp4`, ~2–12 Mbps (scaled to frame size), 30 fps, 96 MB cap per file | ✅ Same library the PRD picked. ⚠️ Falls back to **WebM** when H.264 isn't available, which Instagram won't accept. ✅ **Silent** (no audio path), which is what Posta wants, since music is added in Instagram |
| Renderer | Product supplies **one** `scene.rasterFrameRenderer.renderFrame({ context, state, timeSeconds, … })`, used for both the live canvas and every exported frame | ✅ This *is* the PRD's `renderSlide(slide, t, ctx)` invariant (preview = export) |
| Still export | Runtime-owned PNG/JPEG export at exact pixel size, with progress and cancel | ✅ Covers JPG slides |
| Canvas | One finite artboard with aspect presets, custom size, zoom/pan, and render scale | ⚠️ **One** artboard. A carousel is N slides |
| Controls | A schema-driven control panel (sliders, colors, segmented controls, uploads, collections with add/remove/reorder), plus undo/redo | ✅ Covers slide list, text styles, brand colors, trim, fit/focus |
| Timeline | An optional timeline module with duration, playhead, keyframes | ✅ Needed for video slides. ⚠️ Duration is global, while Posta needs a duration per slide |
| Layers | An optional `layersModule()` | ✅ Needed (PRD names video/image/text/logo layers) |
| Uploads | Image mode, plus **file mode with an `accept` filter**. Bytes stored in the runtime's own browser repository | ✅ Fonts, logos, and video files can all go through file-mode uploads. Toolcraft decodes images only, so Posta decodes video itself |
| Fonts | A font picker backed by a **Google Fonts catalog loaded from a CDN** | ❌ Brand fonts are local uploads, and the PRD says never to load fonts from a CDN at export. This needs a custom control |
| Persistence | Runtime-owned (localStorage + IndexedDB), JSON settings import/export, "Save State as Default" | ✅ Mostly fine. ⚠️ Product code **may not** write IndexedDB/localStorage directly. ⚠️ One workspace, not a list of projects |
| Zip | `fflate` 0.8.3 is already a dependency | ✅ Enough for a zip of the numbered carousel |
| Reorder | `@dnd-kit/*` is already a dependency | ✅ Slide strip reorder |
| Testing | Vitest, Playwright, signed integrity/acceptance/performance checks, an `AGENTS.md` contract for AI agents | ✅ Strong guardrails. ⚠️ A heavy process for a "very small" tool |
| Agent skills | Installs workflow skills (brainstorming, browser, figma, debugging, writing-plans) for Claude Code / Codex / Cursor | ✅ Install with `--agent claude-code` |
| Unused weight | three.js, gltf-transform, meshoptimizer (3D model import) | Neutral. It ships with the starter and is harmless |

### Toolcraft contract rules that shape the build

These come from the generated `AGENTS.md` and `docs/toolcraft/*`. They're enforced by signed files and checks, so they aren't optional:

1. **Don't edit `src/toolcraft/**`, the bootstrap files, or the root Vite/Vitest/Playwright/TS configs.** Product code lives in `src/app/*` and plugs in through `composeToolcraftApp(appSchema, ports)`.
2. **Product code must not create export canvases, call `toBlob`, or trigger downloads for runtime exports.** Non-export downloads go through `actions.onPanelAction` with a real Promise. A product-owned "Export carousel" action has to be built that way, and whether the contract allows it is the biggest unknown (see M0).
3. **Product code never writes localStorage/IndexedDB directly.** Brand-kit files and source media must go through runtime uploads and the resource repository.
4. **Layers and timeline are enabled only on explicit user request.** The PRD supplies that request. Record the quote in `productReadiness` / `exportIntent`.
5. **Optional export (video) needs typed "primary request evidence"** that quotes the user's message.
6. **Each product needs acceptance, browser, and performance evidence, plus an app cover**, before Toolcraft considers it "delivered."
7. **No in-place framework upgrades.** A generated app keeps its runtime copy. Toolcraft has shipped 23 releases since 2026-06-23, so **pin the version** and treat any upgrade as a regeneration.

---

## 2. Recommended stack

| Layer | Choice | Source |
|---|---|---|
| App shell, canvas, control panel, undo, persistence, still export | Toolcraft runtime + UI | Starter |
| Language / build | TypeScript 6, Vite 8, React 19 | Starter |
| Styling | Tailwind 4 + Toolcraft UI tokens | Starter |
| Slide renderer | Canvas2D `renderFrame`, i.e. Posta's `renderSlide` | **Posta** |
| Video decode (source clips) | Mediabunny `Input` + `BlobSource` + video sample sink, frame-accurate at `trimIn + i/30` | Mediabunny from starter, **wiring is Posta's** |
| Video encode | Toolcraft's Mediabunny/WebCodecs backend, **pinned to H.264 MP4 with no WebM fallback** | Starter + **Posta guard** |
| Audio | **None in MVP.** Video slides export silent; music is added in the Instagram app `PROVIDED` | Toolcraft's silent export as is |
| Brand font loading | `FontFace(family, bytes, {weight, style})` → `document.fonts.add`, awaited before every render or export | **Posta** |
| Font metadata & glyph check | **`opentype.js`** (pin an exact version): reads family/weight/style from the file and checks cmap coverage for missing glyphs | **New dependency** |
| Text layout | Custom wrap with `measureText` | **Posta** |
| Logo | SVG rasterized at draw size, or PNG with a warning when upscaled | **Posta** |
| Zip of numbered files | `fflate` | Starter |
| Slide reorder | `@dnd-kit` (or Toolcraft collection reorder) | Starter |
| Toasts / progress | `sonner` + Toolcraft sticky footer progress | Starter |
| Tests | Vitest (unit: constraints, wrap, preflight) + Playwright (browser: export parity) | Starter |
| Supported browser | **Google Chrome on macOS** (VideoToolbox-backed H.264 encode) | Decision |
| Hosting | None. Runs locally with `npm run dev`; a static build is possible later | Decision |

**Deferred (P1+):** ffmpeg.wasm (HEVC/HDR input conversion), Tauri + native ffmpeg, HEIC import. **Not used:** Konva/Fabric (they'd add a second renderer), react-moveable (Toolcraft owns canvas handles), Remotion, any server.

---

## 3. The four gaps Posta must build

### Gap 1: Carousel = many slides, one artboard
- Model slides as a product **collection** (`collectionActions`: add / duplicate / delete / reorder) with one `selectionTarget` for the active slide.
- The canvas renders the **selected** slide. The carousel format (4:5, 1:1, 9:16) sets `canvas.size` once and stays locked for every slide.
- A slide-strip panel shows thumbnails rendered by the same `renderSlide` at small size, plus an "Image" / "Video · 8.0s" badge.
- **Per-slide duration vs global timeline:** when a video slide is selected, set the timeline duration to that slide's trimmed length. Check in M0 that the timeline module allows this.

### Gap 2: Video as a source layer
- Upload with **file mode** (`accept: video/mp4, video/quicktime`) so the runtime stores the bytes and persists them.
- Source footage is MP4 `PROVIDED`. MP4 is only the container, though: an iPhone or editor export can still carry HEVC or HDR video inside it. So the import probe stays, and it's cheap. At import, Mediabunny reads the codec, duration, resolution, rotation and HDR flag. A clip that can't be decoded gets the status **"Needs conversion"** at import, not at export, with the fix: "re-export as H.264 (Most Compatible)". ffmpeg.wasm stays in P1.
- Preview and export both decode frames through Mediabunny at the requested `timeSeconds`. Don't use an `<video>` element in the renderer, because it drops frames and the preview would drift from the export.
- Close every `VideoFrame` right after drawing it.

### Gap 3: Brand kit from local files
- Upload with file mode: `.ttf/.otf/.woff/.woff2` for fonts and `.svg/.png` for logos (light and dark variants).
- `opentype.js` reads each font's family, weight, and style. The weight picker offers **only weights that were uploaded**, so no synthetic bold.
- Custom **"Brand font" control** following Toolcraft's reuse → extend → compose order. Reuse the font-picker list UI, but feed it from uploaded faces instead of the Google catalog.
- Brand colors and 2–3 text styles (Heading, Body, Caption) are schema values. Text layers **reference** style and color IDs so that editing the kit updates every slide.
- Before any render or export, `await document.fonts.load()` for every face in use. If the timeout passes, block the export with "Font X failed to load". Never export with the fallback font.
- **Scope limit:** Toolcraft keeps one workspace, so in MVP the brand kit lives in that workspace and is saved with "Save State as Default". A brand kit shared across separate projects is P1, and it pairs with backup/restore.

### Gap 4: Instagram-safe carousel export
- `src/posta/constraints.ts`: one versioned config with a `lastVerified` date (PRD Appendix b).
- **Preflight** blocks or warns per slide: slide count, dimensions, video length, even dimensions, fonts loaded, H.264 available, estimated file size.
- **Codec guard:** if `VideoEncoder.isConfigSupported(avc1.640028)` fails, block video slides with a clear message. Never deliver `.webm`.
- **"Export carousel" panel action:** renders each slide from a frozen snapshot in order (JPG or MP4), shows status per slide (done / failed / pending) with retry, and produces `01.jpg, 02.mp4, …`, either as a zip via `fflate` or as separate files, plus the numbered thumbnail strip to follow on the phone.
- **Audio: resolved, none.** The user adds music in the Instagram app `PROVIDED`, so video slides use Toolcraft's built-in silent MP4 export. There's no AAC pipeline and no Posta-owned MP4 encoder. The video layer's "mute/keep audio" control from the PRD is dropped from MVP. The export summary keeps a one-line note: "No audio. Add music in Instagram."

---

## 4. Proposed layout (after scaffold)

```
Posta/
  PRD.md, TECH_SCOPE.md
  AGENTS.md, docs/toolcraft/        ← generated, signed (read, don't edit)
  src/toolcraft/                    ← signed runtime copy (don't edit)
  src/app/
    app-schema.ts                   ← controls: format, slides, layers, brand kit, text styles
    app-composition.tsx             ← scene.canvasContent + rasterFrameRenderer + panel actions
    app-acceptance-data.ts          ← productReadiness, exportIntent, interactionOwnership
  src/posta/
    model/        slide, layer, brand-kit types (PRD Appendix c §3)
    render/       renderSlide, text wrap, logo raster, video-frame draw
    brand/        font ingest (opentype.js), FontFace registry, glyph check
    video/        Mediabunny probe + frame source, (P1) audio
    export/       preflight, codec guard, carousel batch export, zip, summary strip
    constraints.ts
  e2e/posta-*.spec.ts               ← app-owned Playwright tests
```

---

## 5. Revised milestones (PRD §d, with Toolcraft folded in)

**M0. Feasibility + Toolcraft-fit spike** (throwaway branch)

1. `git init`, then scaffold with a pinned version:
   ```bash
   npx @pixel-point/toolcraft@0.0.26 create . --force --agent claude-code
   ```
   `--force` keeps `PRD.md` and this file, because they don't collide with generated files.
2. **The PRD's media checks:** your brand font and logo, a real iPhone clip decoded, text over video, H.264 MP4 encoded, one JPG. Then AirDrop both and post a 2-slide test carousel.
3. **Toolcraft-fit checks, each pass/fail:**
   - a. a font file and a video file upload through file mode and survive a reload;
   - b. `renderFrame` can draw a Mediabunny-decoded frame at `timeSeconds`, in both the live canvas and the video export;
   - c. timeline duration can follow the selected slide;
   - d. a product panel action can render and download N numbered files or a zip without breaking the contract checks;
   - e. the WebM fallback can be disabled or blocked;
   - f. `npm test` and the integrity checks still pass.

   **Exit:** if (d) or (b) fails, **don't fight the framework.** Pick one of these:
   - *Option A:* keep Toolcraft, but export one slide at a time using the built-in export, named manually. That's acceptable for a "very small" tool.
   - *Option B:* drop Toolcraft and scaffold plain Vite + React + TS + Mediabunny + fflate + dnd-kit, following PRD Appendix c as written. Every Posta module in `src/posta/` carries over unchanged, which is why it's kept framework-free.

**M1.** Brand kit (fonts, logo, colors, text styles, default logo position) + slide model + `renderSlide` + text/image/logo layers + JPG export. *Exit:* a branded image-only carousel posted from the phone.

**M2.** Video layer (import probe, trim, fill/fit + focus) + silent MP4 export through Toolcraft's built-in encoder and the shared renderer + per-slide status/retry. *Exit:* the branded video+text slide posted, with music added in Instagram.

**M3.** Carousel assembly (strip, reorder, duplicate, locked ratio) + constraints/preflight + numbered batch export + thumbnail strip + 9:16 with safe-zone and grid-crop overlays. *Exit:* one week of real content made in Posta. **This is the MVP.**

**M4 (P1).** Animated text (Toolcraft keyframes are a natural fit), templates, a brand kit shared across projects + backup, ffmpeg.wasm HEVC/HDR conversion, 4:5 → 9:16 duplication.

---

## 6. Risks specific to this stack

| Risk | Why | Mitigation |
|---|---|---|
| Toolcraft contract blocks batch export or video input | Strict signed framework; product code isn't supposed to own downloads | M0 check (d)/(b), with fallback options A and B above |
| Framework churn | v0.0.x, 23 releases in ~3 months, no in-place migration | Pin `@0.0.26`; keep Posta logic in framework-free `src/posta/` |
| Process overhead | Mandatory acceptance, perf, and cover evidence for every surface | Accept it as the price of the shell. It also enforces preview = export parity, which is the PRD's top trust promise |
| WebM delivered by accident | Built-in fallback when H.264 encode is missing | Codec guard + preflight block |
| Playwright's bundled Chromium may lack H.264 encode | Open-source Chromium builds differ from Google Chrome | **Verify in M0.** If it's missing, run MP4 parity tests manually in Chrome; the Playwright config is signed and can't be changed |
| HEVC inside an MP4 file | "MP4" names the container, not the codec | Import probe flags it; user re-exports as H.264 |
| Storage eviction | IndexedDB holds the font, logo, and video bytes | `navigator.storage.persist()` (verify Toolcraft requests it), keep the original files on disk, JSON settings export |

---

## 7. Decisions (resolved 2026-10-12)

| Question | Answer | Effect |
|---|---|---|
| Open Question 4: audio | Music is added in the Instagram app `PROVIDED` | Silent MP4s. Toolcraft's export is used as is, with no AAC or custom encoder. Gap 4 shrinks to preflight, codec guard and batch export |
| Open Question 3: footage | MP4 files `PROVIDED` | Import probe still checks the codec inside. ffmpeg.wasm stays P1 |
| Font license and formats | Licensed, formats known to work `PROVIDED` | No license check in M0. Glyph coverage is still checked in the editor (PRD failure state "fallback font") |
| Package manager | `npx` (npm) | As suggested |

No decisions block M0.
