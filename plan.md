# Plan: project files are back (storage redesign, phase 1)

For the agent implementing it. Read `AGENTS.md` first; its rules apply. The design and the owner's decisions are in `docs/storage-redesign.md`; how the old feature worked is in `docs/project-backup-log.md`; the old code is at commit `392ff45` (`git show 392ff45:<path>`).

**Do not commit, push, release or bump the version.** When done, stop and hand back with the checklist at the end; the work is reviewed before the owner releases it.

## Goal

Work is never only in the browser. A user can save their whole project, still editable, to a `.posta` file in every browser, open it again (here or on another device), see at all times whether their latest work is in a file, and learn about storage problems before a save fails.

Owner decisions (fixed, don't revisit):

1. One workspace per browser. Opening a project replaces the current work, after offering to save a copy first.
2. Downloads only. **No** File System Access autosave in this phase (that is phase 2).
3. Fonts installed on the computer are **not** put in the file (names only, as today). Uploaded fonts are.
4. A save status sits in the top bar, next to the version chip.

Out of scope: autosave to disk, several projects, cloud, accounts, any new network host.

## What exists today (read these)

| Area | File | Notes |
| --- | --- | --- |
| Workspace saving | `src/posta/workspace-storage.ts`, `src/app/workspace-storage-setup.ts` | IndexedDB `posta-workspace`, read once before render, kept in memory. `installedWorkspaceStorage()` gives `getItem` / `setItem` (async write). Other tabs hear writes over BroadcastChannel. |
| Save controller | `src/toolcraft/runtime/state/persistence-controller.ts` | Reports `stale-snapshot` when the stored workspace differs from what this tab last saved: that is how a tab stops saving after another tab (or a restore) writes. |
| Save-failed notice | `src/toolcraft/runtime/react/app-shell/toolcraft-persistence-conflict-notice.tsx` | "Saving paused" card, and the bottom-left "Can't save…" alert. No button now. |
| Crash screen | `src/app/CrashScreen.tsx`, `src/app/workspace-reset.ts` | Reload and Reset. `workspace-reset.ts` has the `posta:*` settings rule (`isWorkSetting`, device-only keys). |
| Media bytes | `src/toolcraft/runtime/source-assets/repository/indexeddb-binary-asset-repository.ts` | IndexedDB `toolcraft-binary-assets`. Refs are SHA-256 digests of the content, so a file is already stored once. Leases (`beginLease` → `put` → `commit` / `rollback`) keep new files from cleanup. See `toolcraft-source-asset-owner.ts:53` for how it is opened today (`getPersistedResourceRefs` reads the installed workspace storage, not localStorage). |
| Persistent storage | `src/posta/storage-persistence.ts`, `StorageSafetyHost` in `src/app/EditorHosts.tsx` | Asked on first upload. |
| Top bar | `src/app/VersionMenu.tsx`, mounted in `src/app/app-composition.tsx:155` (`chrome.topLeft`) | The "Posta v…" chip and release menu. |
| Imports | `src/toolcraft/runtime/source-assets/` (`source-asset-coordinator.ts`, `source-asset-import-runner.ts`, `source-asset-admission.ts`) | Upload buttons, drops and pastes all end up here. |
| Missing fonts | `src/app/missing-fonts.ts`, `SlideLabel.tsx` | Already shows "⚠ Missing font" on a slide. |
| Old feature | `392ff45`: `src/posta/project-file.ts` (+ `.test.ts`), `src/app/project-transfer.ts`, `src/app/ProjectMenuItems.tsx`, `src/app/CrashScreen.tsx`, `e2e/project-safety.spec.ts`, and the backup context in the notice | Start from these; they wrote localStorage, which is now wrong. |

## Work, in order

### 1. File format — `src/posta/project-file.ts` (framework-independent)

A `.posta` file is a zip. Keep the extension (Safari unpacks `.zip` downloads) and the accept string `.posta,.zip,application/zip`.

**Format 2 layout:**

```
project.json          deflated
media/<ref>           one entry per stored file, stored (method 0), named by its ref (SHA-256)
```

`project.json`:

```jsonc
{
  "format": "posta-project",
  "formatVersion": 2,
  "postaVersion": "0.4.9.0",
  "savedAt": "2026-11-02T14:03:00.000Z",
  "workspace": { "version": 0, "state": {} },   // exactly the stored workspace JSON
  "settings": { "posta:ruler-guides:v1": "…" },  // isWorkSetting() keys only
  "resources": [{ "ref": "…", "path": "media/…", "contentType": "video/mp4", "dependencies": [], "size": 123 }],
  "missingRefs": []
}
```

**Writer: never hold the whole project in memory.** The old `zipSync` copied every video into one buffer. Instead build the zip as a `Blob` of parts:

- For each stored file: stream its Blob (`blob.stream()`) once to compute CRC-32, then add `[localHeader, storedBlob]` as parts. The stored Blob from IndexedDB is referenced, not copied. CRC and size are known before the header, so no data descriptors.
- Then `project.json` (deflate with fflate, already a dependency), the central directory and the end record.
- Write CRC-32 as a small table-based function in this module (fflate doesn't export one), with a unit test against known values.
- No ZIP64: if the total passes 4 GiB − 1, throw `ProjectFileError("This project is larger than 4 GB, so it can't be saved as one file yet. Remove some videos and try again.")`.
- Gather resources with the old `gatherProjectResources` (follows dependencies, reports missing refs instead of failing).

**Reader: read from the `File` with slices, not `arrayBuffer()`.**

- Find the end-of-central-directory record in the last 64 KiB + 22 bytes, read the central directory, then each entry's local header for the data offset.
- Method 0 entries → `file.slice(start, end)` (no copy). Method 8 (someone re-zipped it in Finder) → inflate that entry with fflate. Anything else → damaged.
- Check CRC-32 of each entry by streaming the slice; a mismatch → damaged.
- **Read format 1 too** (v0.3.x–0.4.3.0 backups: `resources/<n>` paths, `exportedAt`). Same reader; paths come from the manifest.
- Return resources as `{ ref, blob, contentType, dependencies }` (a Blob, not bytes).
- Error messages (shown to the user, keep these words):
  - not a zip / no manifest / wrong `format`: "This file isn't a Posta project. Choose a .posta file saved from Posta."
  - `formatVersion` > 2: "This project was saved by a newer version of Posta. Open it in the latest Posta."
  - bad manifest, bad CRC, unknown method: "This project file is damaged and can't be opened."
  - manifest lists media the zip doesn't have: "This project file is missing some of its media and can't be opened."

File name: `posta-project-YYYY-MM-DD.posta` (local date), as before.

### 2. Browser side — `src/app/project-transfer.ts`

Bring back from `392ff45`, changed for IndexedDB:

- `registerWorkspaceStore(store)` from `StorageSafetyHost` (as before), so a copy has the latest edits even when saving failed, and the crash screen can still use it.
- Read the workspace from the live store (`createToolcraftPersistenceSnapshot`), else from `installedWorkspaceStorage()?.getItem(workspaceKey)`. **Not localStorage.**
- Open the repository the way `toolcraft-source-asset-owner.ts` does (`getPersistedResourceRefs` from the installed workspace storage).
- Move the `posta:*` settings rule (`isWorkSetting`, device-only keys) into one shared helper used by `workspace-reset.ts` and this file. Add the new device-only key from step 4.
- `saveProjectCopy()` → builds the file and downloads it through a hidden link; revoke the blob URL after 60 s (Safari reads large blobs after `click()` returns). Returns `{ missing }`. If files were missing: "One file this project uses had already been lost from this browser, so the copy doesn't include it." (plural: "N files … them").
- `readProjectFile(file)` → reader + `parseToolcraftPersistenceSnapshotResult` check, as before (incompatible version → "This project was saved by a version of Posta that can't open here. Open it in the latest Posta.").
- `restoreProject(project)`, in this order so a failure keeps the current work:
  1. **Space check first** (step 6): if the media doesn't fit, stop with "This project needs about 1.2 GB, more than this browser has left for Posta. Free up disk space and try again."
  2. Put every resource into the repository in one lease; roll back on error.
  3. Mark "opening a project" (module flag) so this tab's "Saving paused" card doesn't flash before the reload.
  4. `await installedWorkspaceStorage().setItem(workspaceKey, …)`, then replace the `posta:*` work settings.
  5. Record the opened file as the last copy (step 4), so the status says the work is in a file.
  6. Ask for persistent storage (max 1 s), reload.
  - On failure: "Couldn't open the project, so your current work was kept. The browser may be out of storage space." If storage is unavailable: "This browser can't store media for Posta, so the project can't be opened here."
- Other open Posta tabs get the write over BroadcastChannel and show "Saving paused" — that is correct, keep it.
- Saved work goes through `deck-migrations.ts` after the reload as usual. **Do not change `postaDataVersion`**: the workspace format doesn't change.

### 3. Entry points

- **Version chip menu** (`VersionMenu.tsx`): a first group above the versions: **Save a copy** `⌘S`, **Open project…** `⌘O`, **Storage…**. Show `Ctrl` instead of `⌘` off macOS.
- **Shortcuts:** ⌘S / Ctrl+S saves a copy, ⌘O / Ctrl+O opens. Always `preventDefault` (no browser "Save page"). Listen on `window` in the capture phase (Safari doesn't focus clicked buttons; don't rely on focus). Work while a text box is being edited. Ignore while a modal dialog is open, and ignore repeats while a save is running.
- **Open dialog** (`ProjectMenuItems.tsx`-style, restyled with the current dialog look, like the slide delete dialog): file input (`accept` above). Then:
  - Errors: title "Can't open project", the message, OK.
  - Confirm: title `Open "<file name>"?`, text "It replaces the slides, media, logos and fonts in this browser. Save a copy of your current work first if you want to keep it." Buttons: Cancel, **Save a copy first** (saves, stays in the dialog), **Open project**. Skip the confirm when the current workspace is still the untouched default.
- **Drop a `.posta` file** anywhere on the editor → the same open flow, instead of being refused as media. Find where drops are admitted (step 6 touches the same place).
- Dialog and status text use the existing UI kit (`@/toolcraft/ui`) and Posta's skin (`chrome-skin.css`, `posta-chip` / `posta-key`, the tray look of popovers). No new visual language; the owner may supply Figma frames later.

### 4. Save status — `src/posta/backup-status.ts` + `src/app/SaveStatus.tsx`

A chip right of the version chip (`chrome.topLeft`), same chip style.

- **Fingerprint** of the work: a hash of the saved workspace JSON with the canvas zoom and pan removed (moving the view isn't an edit). Find those fields in the persisted snapshot and strip them; unit-test that a pan doesn't change the fingerprint and a text edit does.
- **Last copy** in localStorage `posta:last-copy:v1` = `{ at: ISO date, fingerprint }`. It describes this browser, so it is **device-only**: never saved into project files. Reset workspace removes it. Set after a successful Save a copy and after opening a project.
- States (pure function in `backup-status.ts`, unit-tested, `now` passed in):

| Condition | Text | Tone |
| --- | --- | --- |
| Workspace is the untouched default | (hidden) | |
| Never saved a copy | Only in this browser | neutral; **warning** after 3 days since the first save of non-default work, or after the first upload |
| Copy matches current work | Copy saved Oct 12 (today: "Copy saved 2:14 PM") | neutral, quiet |
| Work changed since the copy | Changed since copy on Oct 12 | neutral; **warning** after 3 days |
| Storage ≥ 80 % used (step 6) | Storage almost full | warning; click opens Storage |

- Click (except "Storage almost full") = Save a copy. While saving: "Saving copy…". Tooltip: "Your work is saved in this browser. Save a copy to keep it safe or open it on another device. ⌘S".
- Recompute on each successful workspace save (subscribe to the persistence status), not on every keystroke.

### 5. Recovery screens

- **Save-failed notice** (toolcraft notice file): bring back a backup slot — a small React context Posta provides with `saveProjectCopy` (old name `ToolcraftPersistenceBackupContext`; keep the toolcraft change small and commented "Posta fork: …"). Button **Save a copy** on all "Can't save…" variants (not on "Saving paused"). Copy:
  - quota: "Your latest changes are only in this tab. Save a copy to keep them, then free up space."
  - unavailable: "Site data is blocked, so nothing is kept after you close this tab. Save a copy to keep your work, or allow site data and reload."
  - unknown: "Your latest changes are only in this tab. Save a copy to keep them."
  - Errors in the button: show inline in the notice, not `window.alert`.
- **Crash screen:** **Save a copy** first, then Reload, then Reset workspace…. Status line under the buttons ("Saving a copy…", "Copy saved. Open it later with Open project in the Posta menu.", or the missing-files message). Reset confirm text: "This deletes the slides, media, logos and fonts saved in this browser and starts empty. It can't be undone, so save a copy first."

### 6. Storage — `src/posta/storage-space.ts` + `src/app/StoragePanel.tsx`

- `storage-space.ts` (framework-independent, injectable `navigator.storage` like `storage-persistence.ts`): `readSpace()` → `{ usage, quota } | null` from `estimate()`; `fits(bytes, space)` with a 5 % margin; `nearlyFull(space)` at ≥ 80 %. Unsupported → `null`, and every check passes (never block on a missing API).
- **Storage popover** (from the menu and the warning chip), tray look:
  - "Posta is using 1.4 GB of about 60 GB this browser allows." with a thin bar.
  - "This browser has agreed to keep Posta's data." / "This browser may clear Posta's data when space runs low." + **Ask to keep it** (calls `persist()`, then re-reads `persisted()`). Safari line when not persisted: "Safari can clear site data after days without a visit, so save a copy often."
  - "This project: 820 MB" (sum of its resource sizes) and **Uploaded media…** which opens the existing media popover, where files can be removed. Don't build a second media manager.
  - **Save a copy** button.
- **Import check:** at the single point where a batch of files is admitted (find it in `src/toolcraft/runtime/source-assets/`; a small, commented fork change or a Posta hook), sum the file sizes; if they don't fit, refuse the whole batch before anything is stored: "This 2.1 GB video doesn't fit in the space this browser has left for Posta. Free up disk space or remove media you no longer use." (for several files: "These files (2.4 GB) don't fit …"). Use the runtime's existing import error feedback.
- **80 % warning:** after a successful save, at most once a minute, re-read the estimate; at ≥ 80 % the status chip shows "Storage almost full".
- Also ask for persistent storage when a project is opened (step 2) — already in the order.

### 7. Tests

Unit (Vitest, next to the code):

- `project-file.test.ts`: v2 round trip (workspace, settings, resources with dependencies, missing refs); **v1 fixture opens** — generate `src/posta/__fixtures__/project-v1.posta` once with the `392ff45` writer (small: one image, one font) and commit it with the tests; method-8 entry opens; CRC mismatch, truncated file, wrong `format`, newer `formatVersion`, missing media each give the right message; > 4 GiB refused (fake sizes, don't allocate); CRC-32 known values.
- `backup-status.test.ts`: every row of the table, the 3-day rules, pan vs edit fingerprint.
- `storage-space.test.ts`: fits / margin / nearly full / unsupported.
- Settings helper: device-only keys never travel; `posta:last-copy:v1` is device-only.

Browser (`e2e/project-safety.spec.ts`, back from `392ff45` and updated; use `readSavedWorkspace` / `editSavedWorkspace` from `e2e/posta-test-helpers.ts`, never localStorage for the workspace):

1. Make slides with text, a photo, a video, a logo and an uploaded font → ⌘S downloads `posta-project-….posta` → clear all site storage → ⌘O opens it → everything is back and **editable** (change a text box, move the photo), and the status says "Copy saved …".
2. Status: hidden on a fresh workspace; "Only in this browser" after an edit; "Copy saved" after ⌘S; "Changed since copy" after another edit; panning alone doesn't change it.
3. Opening a file that isn't a project, and a damaged one, shows "Can't open project" and keeps the current work.
4. Open confirm: **Save a copy first** downloads, then **Open project** replaces the work; Cancel keeps it.
5. A v1 file (the fixture) opens.
6. Storage full (make `setItem` fail with `QuotaExceededError`): the notice offers **Save a copy**, and the downloaded copy has the unsaved edit.
7. Crash (force an error): crash screen saves a copy that has the latest edits; Reset asks first.
8. Import check: stub `navigator.storage.estimate` to almost full → importing a video is refused with the message and nothing is stored.
9. Two tabs: opening a project in tab A shows "Saving paused" in tab B, and **not** in tab A before its reload.
10. Dropping a `.posta` file on the editor opens the confirm.

Run in both engines: `npm run test:e2e` and `npm run test:e2e:safari`. Downloads and file inputs work in Playwright WebKit; if a case can't run in WebKit, say which and why.

Manual (report results): a project with a ~1 GB video in Chrome and Safari — Save a copy and Open stay responsive and the tab's memory doesn't grow by the file size (Activity Monitor / Chrome Task Manager).

### 8. Docs (no release)

- `AGENTS.md`: replace "There is no way to move it yet…" (Deploying) with how project files work and where the code is; add `project-file.ts` / `project-transfer.ts` / `storage-space.ts` under Layout or Working rules as fits.
- `docs/project-backup-log.md`: one line at the top: "Brought back, redesigned, in 0.4.9.0 — see `docs/storage-redesign.md`."
- `docs/storage-redesign.md`: mark phase 1 built.
- `CHANGELOG.md`: draft a `v0.4.9.0` entry in the house style (short bold lead, plain sentences), **but don't add it to `versions.ts` or archive**: the owner confirms the number.

## Rules while building

- Nothing leaves the browser; no new hosts in `public/_headers`.
- Keep `src/posta/` framework-independent; UI in `src/app/`. Toolcraft edits small, each commented with why Posta needs it.
- Match the surrounding code: comment density, naming, idioms (see `export-folder.ts`, `storage-persistence.ts`).
- One renderer stays one renderer; nothing here touches rendering.
- `npm run lint`, `npm run typecheck`, `npm test` all pass; both e2e suites pass (or failures are listed with output).

## Hand-back checklist

Report each, plainly:

- [ ] Files added / changed (list), and every `src/toolcraft/` change with its reason
- [ ] lint / typecheck / unit / e2e Chromium / e2e WebKit results (paste failures)
- [ ] The 1 GB manual check in Chrome and Safari: what you saw
- [ ] Anything from this plan not done or done differently, and why
- [ ] Screenshots: status chip in each state, menu group, open confirm, error dialog, Storage popover, notice with Save a copy, crash screen
- [ ] Draft CHANGELOG entry text
