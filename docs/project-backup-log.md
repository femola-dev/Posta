Brought back, redesigned, in owner-confirmed 0.4.9.0, registered and frozen locally on 2026-11-03. Public deployment remains separate — see [storage-redesign.md](storage-redesign.md).

# Project files, backup and Open project — how they worked (removed in v0.4.4.0)

Posta shipped a project file from v0.3.x until v0.4.3.0. In v0.4.4.0 (2026-10-22) the owner removed every part of it, to rethink the UX and storage before bringing it back in a later major release. This log records how it worked at removal, so the redesign can start from it.

**Recover the code:** commit `392ff45` (Posta v0.4.3.0) has all of it. For example:

```bash
git show 392ff45:src/posta/project-file.ts
```

| File (at `392ff45`) | What it did |
| --- | --- |
| `src/posta/project-file.ts` | The `.posta` file format: write, read, validate. Framework-independent. |
| `src/posta/project-file.test.ts` | Unit tests for the format (round trip, damaged files, newer versions, missing files). |
| `src/app/project-transfer.ts` | Browser side: read the workspace and stored files, download, restore, reset. |
| `src/app/ProjectMenuItems.tsx` | Download project / Open project items and their dialogs in the top-left Posta menu. |
| `src/app/CrashScreen.tsx` | "Download backup" on the crash screen. |
| `src/routes/index.tsx` | Handed "Download project" to the storage notice (`ToolcraftPersistenceBackupContext`). |
| `src/toolcraft/runtime/react/app-shell/toolcraft-persistence-conflict-notice.tsx` | The storage notice; showed the app's backup button. |
| `src/app/EditorHosts.tsx` | `StorageSafetyHost` registered the live store for downloads. |
| `e2e/project-safety.spec.ts` | Browser tests: download → clear storage → open; bad file; storage full; crash. |

## Where Posta kept work

Everything stays in the visitor's browser, per site (localhost, each frozen build's own `v<N>.localhost` host, and the deployed site are separate). Since 0.4.5.0 the workspace is in IndexedDB `posta-workspace` instead of localStorage (`src/posta/workspace-storage.ts`), under the same key and format; the list below is as of 0.4.4.0.

- **localStorage `toolcraft:posta:state:v2`** — the workspace: slides, text, layout, brand values, canvas size, zoom and pan, the list of media assets (references, not bytes). Saved automatically after every edit.
- **localStorage `posta:*`** — Posta's own settings, such as ruler guides (`posta:ruler-guides:v1`) and the installed-fonts list cache (`posta:installed-fonts:v1`, device-only).
- **IndexedDB `toolcraft-binary-assets`** — the bytes of uploaded photos, videos, logos and font files, keyed by reference. Files no saved workspace refers to are cleaned up.
- **IndexedDB `posta-installed-fonts`** — bytes of installed fonts in use, a cache for fast reloads (device-only).
- **`navigator.storage.persist()`** is requested the first time something is uploaded (`src/posta/storage-persistence.ts`), so Chrome and Safari are less likely to evict the data. This stays in the app.

## The `.posta` file

A zip (fflate) with the extension `.posta`, because Safari unpacks downloaded `.zip` files. Named `posta-project-YYYY-MM-DD.posta`.

- **`project.json`** — the manifest:
  - `format: "posta-project"`, `formatVersion: 1`
  - `postaVersion`, `exportedAt`
  - `workspace` — exactly the JSON stored under `toolcraft:posta:state:v2` (`{ version, state }`)
  - `settings` — Posta's `posta:*` localStorage entries, except device-only ones (`posta:installed-fonts:v1`, `posta:reel-default:v1`)
  - `resources` — one entry per stored file: `ref`, `path`, `contentType`, `dependencies`
  - `missingRefs` — files the workspace referred to that this browser had already lost
- **`resources/<n>`** — each stored file's bytes, uncompressed (media is already compressed). Dependencies were followed, so derived files came along.

**Included:** slides, text, layout, backgrounds, brand colors, uploaded media, logos and uploaded fonts, ruler guides, canvas size and view.
**Not included:** fonts installed on the computer (only their names are saved; the other device must have them), undo history, browser permissions.

## The flows

### Download project (Posta menu, top left)

1. The workspace came from the live store when the editor was running, so the download had edits even when saving had failed; otherwise from the last save in localStorage.
2. Each referenced file was read from IndexedDB. Missing ones were listed rather than failing the download.
3. The zip downloaded through a temporary link; the blob URL was revoked after 60 s (Safari reads large blobs after `click()` returns).
4. If files were missing: "One file this project uses had already been lost from this browser, so the download doesn't include it."

Menu text: **Download project** — "Your slides, media, logos and fonts in one file, to keep safe or open in another browser."

### Open project (Posta menu)

1. **Open project…** — "Replace the work in this browser with a downloaded project." A file picker accepting `.posta,.zip,application/zip`.
2. The file was read and checked. Errors, shown in a dialog titled "Can't open project":
   - not a zip or no manifest: "This file isn't a Posta project. Choose a .posta file made with Download project."
   - `formatVersion` newer than the app: "This project was saved by a newer version of Posta. Open it in the latest Posta."
   - workspace saved by a Posta version this build can't read: "This project was saved by a version of Posta that can't open here. Open it in the latest Posta."
   - bad manifest: "This project file is damaged and can't be opened." Missing resource bytes: "This project file is missing some of its media and can't be opened."
3. Confirmation: **Open "<file name>"?** — "It replaces the slides, media, logos and fonts in this browser. Download your current work first if you want to keep it." Buttons: Cancel, **Download current work**, **Open project**.
4. Restore order made a failure harmless: all files went into IndexedDB first (one lease, rolled back on error), then the workspace and settings into localStorage, then persistent storage was requested (max 1 s) and the page reloaded. The running editor saw a newer save and stopped saving, so it couldn't overwrite the opened project before the reload.
5. On failure: "Couldn't open the project, so your current work was kept. The browser may be out of storage space."

Saved work from older versions was upgraded on load by the usual `deck-migrations.ts` path, as with any restored workspace.

### Storage notice (bottom left, when a save fails)

The notice itself stays in v0.4.4.0; only its button and the download wording went.

| Reason | Title | Text (at `392ff45`) |
| --- | --- | --- |
| Storage full (`QuotaExceededError`) | Can't save: storage is full | "…your latest changes are only in this tab and are lost if you close it. Download them now, then remove media you no longer use to free space." |
| Storage blocked (private window, blocked site data) | Can't save in this browser | "…your work is only in this tab and is lost if you close it. Download it to keep it." |
| Anything else | Can't save your changes | "Your latest changes are only in this tab and are lost if you close it. Download them to keep them." |

Button: **Download project**; problems were reported with `window.alert`. Every further edit retried the save; the notice stayed until one succeeded.

### Crash screen

Shown instead of the editor by the root error boundary. At `392ff45`: **Download backup** (status line: "Preparing the backup…", then "Backup downloaded. Open it later with Open project in the Posta menu." or the missing-files message), **Reload**, **Reset workspace…** (confirm: "This deletes the slides, media, logos and fonts saved in this browser and starts empty. It can't be undone, so download a backup first." → **Delete and reset**). Reset removes the workspace and `posta:*` settings and reloads; the stored files are then cleaned up as unused. Reload and Reset stay in v0.4.4.0.

## What to rethink

Noted while removing it:

- **Downloads without a way back.** v0.4.4.0's first draft removed Open project but kept both backup buttons, so backups could be saved but never opened. Backup and restore have to ship together.
- **Hidden entry points.** Download and Open lived in the version menu; most people never opened it. The only other place was screens that appear when something has already gone wrong.
- **Replace-only.** Open project replaced the whole workspace; there was one workspace per browser, so there was no "open as a second project" or merge.
- **Installed fonts don't travel.** Only uploaded fonts are in the file.
- **Size.** Videos make the file large, and the whole zip is built in memory (`zipSync`) before downloading.
- **Storage.** Work lives per browser and per site and can be evicted; persistent storage is only a request. Quota warnings come only after a save has failed. A redesign may want to show usage early (`navigator.storage.estimate()`), and to look at OPFS or the File System Access API for saving to a real file (Chrome-family only; Safari and Firefox would need a fallback).
- **The storage notice is hard to read**: its destructive alert has an almost transparent background, so its text sits over the slides.
- **PRD.md** still lists bundle backup/restore and storage durability among its risks and P1 items; the redesign should start there.
