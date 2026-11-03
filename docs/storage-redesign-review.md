# Storage redesign — implementation review

Phase 1 code is implemented with the owner's **500 MB whole-project cap** added on 2026-11-03. The owner confirmed **0.4.9.0**; it is registered and frozen locally at `public/builds/v0.4.9.0/`. Its frozen upload/export/restore checks passed in Chromium and WebKit. No commit, push or deployment was made. Earlier validation sections below record the implementation history; the [public-launch audit](public-launch-audit.md#resolution--2026-11-03) has the latest fixes and checks.

**Correction to the earlier stress-case diagnosis:** the retained 1 GB trace ends on Posta's insufficient-storage error. The test then waited for a reload that should not happen after a refused open. The prior wording that WebKit restore was hanging was incorrect. The 498 MB boundary check now saves and restores successfully in both engines, using a fresh storage partition. Native Safari / Chrome Activity Monitor checks are still not claimed.

## Confirmed same-file saves (2026-11-03)

Validation: lint, typecheck, **168 unit tests**, and build passed. The scoped browser run passed **25 cases in Chromium** and **24 in WebKit** (one unsupported native-handle case skipped). Final save-specific checks passed **6 in Chromium** and **5 in WebKit**, including blocked history storage and clearing the previous disk destination after opening a project.

- Save / Cmd+S calls the native save picker directly during the user action, then builds the archive and writes the selected file. Later saves reuse the same handle with truncation, so shorter projects leave no trailing old bytes. The archive's `savedAt` changes with the new snapshot.
- Confirmation requires both an accepted picker / permission request and a successful writable-stream close. The timestamp, status chip and success toast stay unchanged on cancellation or failure.
- The file handle is stored in device-only IndexedDB `posta-project-file`. A local token prevents a cleared or replaced project from reviving an old destination. Save as… selects a new primary file. Opening a project through a file input and Reset clear the old destination.
- Download a copy remains available, including in Safari / Firefox. Its message explicitly says the app cannot confirm whether the download was saved, and it never records a confirmed save. Old download-click save claims are ignored.
- New code: `src/posta/project-file-save.ts` and its tests; `src/app/project-save-target.ts`; `e2e/project-file-save.spec.ts`. The existing transfer, status, menu, recovery and settings modules now use the confirmed result.
- Unit coverage includes picker cancellation, delayed close, failed write / close, permission denial, same-file replacement, Save-as cancellation, duplicate shortcuts, reloaded handles and explicit unconfirmed copies. Browser coverage holds picker completion and stream close separately and uses a real Chromium file handle to verify persistence and overwrite.
- Native OS picker UI is not driven by Playwright. Picker responses are stubbed for confirmation / cancellation tests; the persistence test uses a real origin-private file handle. The native-handle test is skipped in WebKit because that browser has no chosen-file picker.

## 500 MB follow-up validation

- Lint, typecheck, **153 unit tests in 29 files**, and build passed.
- **16 browser cases passed in Chromium and 16 in WebKit**, including a real 498 MB project save/open, rejection of a further 2 MB upload, normal recovery / portability flows, oversized project rejection, and aggregate-batch rejection.
- Final entry-point checks passed: **3 additional cases in each engine**, covering clear error feedback for logos and uploaded fonts, normal SVG import and the complete project round trip.
- The cap covers the archive on disk and its expanded entries. New imports count existing media plus workspace/settings bytes and reserve 1 MB for metadata / edits. Runtime imports are serialized so concurrent batches cannot each claim the same free budget.
- Existing oversized work is preserved, but adding files and saving a project copy require reducing it below the cap. The limit is an admission policy, not a data-format change; `postaDataVersion` is unchanged.

| 498 MB video project | Chromium | WebKit |
| --- | ---: | ---: |
| Save | 1.673 s | 6.174 s |
| Open / restore | 2.471 s | 10.473 s |
| Max heartbeat gap during save | 34.7 ms | 322 ms |
| Max heartbeat gap during archive read | 30.2 ms | 63 ms |
| Aggregate browser-descendant RSS increase | 436 MB | 276 MB |

These are automated engine checks with a padded MP4, not native browser Task Manager measurements. Raw results are in `/tmp/posta-large-project-chromium/result.json` and `/tmp/posta-large-project-safari/result.json`. Browser artifacts are in `/tmp/posta-cap-chromium/` and `/tmp/posta-cap-webkit/`. [The retained older quota refusal](/tmp/posta-old-webkit-final-frame.jpeg) explains the former test timeout.

The remaining sections retain the original implementation inventory and validation history.

## Files added

- `src/posta/project-file.ts` and `.test.ts`: format-2 ZIP writer, sliced reader, CRC, format-1 compatibility and validation.
- `src/posta/backup-status.ts` and `.test.ts`: stable work fingerprints, copy history and age-based reminders.
- `src/posta/project-limits.ts` and `.test.ts`: 500 MB shared budget and upload headroom.
- `src/posta/storage-space.ts` and `.test.ts`: quota estimates, margin, warning threshold and import feedback.
- `src/posta/work-settings.ts` and `.test.ts`: shared work / device settings rules.
- `src/posta/__fixtures__/project-v1.posta` and `project-v1.md`: small legacy project generated with the actual old writer, plus provenance.
- `src/app/project-transfer.ts`: latest live state backup, leased media restore and IndexedDB workspace replacement.
- `src/app/project-ui.ts`: shared menu / keyboard / drop save and open state.
- `src/app/ProjectMenuItems.tsx`, `SaveStatus.tsx`, `StoragePanel.tsx`, `ProjectSafety.module.css`: dialogs, shortcuts, file input, drop flow, chip and Storage tray.
- `e2e/manual/large-project.spec.ts`: opt-in 498 MB boundary archive, RSS, heartbeat and aggregate-budget check; restore uses a fresh context.
- This review document.

## Existing files changed

- `src/app-bootstrap.tsx`: provides project recovery actions to the runtime notice.
- `src/app/CrashScreen.tsx`: Save a copy, inline status and stronger reset copy.
- `src/app/EditorHosts.tsx`: registers the live store and mounts the project host.
- `src/app/BrandKit.tsx`: displays rejected font/logo imports, including the project limit, in a clear dialog.
- `src/app/InsertControl.tsx`: includes uploaded SVGs in the project budget.
- `src/app/MediaLibrary.tsx`: checks a complete original batch before conversion or importing files individually.
- `src/app/VersionMenu.tsx`: Save a copy, Open project and Storage above release history.
- `src/app/app-composition.tsx`: top-bar status beside the version chip and quota admission hook.
- `src/app/workspace-reset.ts`: shared settings rule and removal of this browser's copy history.
- `src/posta/workspace-storage.ts` and `.test.ts`: durable replacement that keeps the old cache on failure; idle cross-tab notifications; resume pending saving after a failed restore.
- `e2e/core.spec.ts`: menu expectations updated for restored project actions.
- `e2e/panel.spec.ts`: the existing fallback eyedropper test now yields one task before picking, matching the app's deferred pointer-listener installation. This fixed an observed timing race without changing the color feature.
- `e2e/project-safety.spec.ts`: portable media / text / font / logo round trip, status, bad archives, confirmation, drops, v1, recovery, quota, text-edit shortcuts, restore failure and cross-tab coverage.
- `AGENTS.md`, `docs/storage-redesign.md`, `docs/project-backup-log.md`, `CHANGELOG.md`: current behavior and release notes.

The pre-existing untracked `plan.md` was read and left unchanged.

## Every Toolcraft change and its reason

- `runtime/react/app-shell/toolcraft-persistence-conflict-notice.tsx`: small backup context, Save a copy with inline messages, and a reactive opening flag to suppress this tab's notice during replacement.
- `runtime/react/app-shell/use-toolcraft-persistence.ts`: idle external-write subscription; avoids scheduling, lifecycle flushes and unload prompts during replacement.
- `runtime/state/persistence-storage.ts`: optional replacement flag and external-write subscription in the storage port.
- `runtime/state/persistence-controller.ts` and `.test.ts`: a timer scheduled before restore must not overwrite the incoming project.
- `runtime/source-assets/source-asset-admission.ts`: app-provided asynchronous import check.
- `runtime/source-assets/source-asset-import-runner.ts`: runs quota and project-budget checks before preparing or storing the batch, using existing feedback; serializes admission and publication to prevent concurrent batches exceeding the shared cap.

Each runtime extension is commented with its Posta-specific reason.

## Validation

- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm test`: 149 tests passed in 28 files.
- `npm run build`: passed. Vite reports its existing large-chunk advisory.
- Full WebKit suite: **94 passed, 1 skipped** (the opt-in 1 GB stress test). After the final checksum reader change, all **14 project-safety tests passed** again.
- Full Chromium suite: **93 passed, 1 failed, 1 skipped**. The failure happened when a development-server hot reload collapsed Slides during the quota test. That quota case passed in the final rerun, together with the final 1 GB check (**2 passed**). Every ordinary Chromium case has passed; the full run itself is recorded with the failure below rather than relabeled as clean.
- The existing Chromium eyedropper fallback test initially exposed a deferred-listener timing race. Its readiness fix passed **5 consecutive reruns** and then passed in the full suite.
- `git diff --check`: passed.

The opt-in Chromium 1 GB video check passed after CRC processing was bounded and yielded to the browser:

| Measurement | Chromium |
| --- | ---: |
| Video size | 1,000,000,000 bytes |
| Save / download | 3.752 s |
| Open / restore | 2.736 s |
| Longest heartbeat gap during save | 35.2 ms |
| Longest heartbeat gap through open | 27.5 ms |
| Sampled RSS increase across browser descendants | 587,710,464 bytes (about 588 MB) |

This samples aggregate browser-descendant process RSS across saving, clearing the browser and rehydrating the project; it is not a tab heap or native browser Task Manager measurement. The increase is substantial, although below the 1 GB file size. No whole-file byte buffer is created by the archive codec. Raw results: `/tmp/posta-large-project-chromium/result.json`.

The first large-file check exposed a 2.4 s main-thread CRC pause. The final implementation scans 4 MB Blob slices and yields between bounded CPU chunks. Long Blob streams produced I/O failures in the 1 GB WebKit check, so checksums use bounded slice reads instead of the plan's single Blob stream. The archive remains a Blob of parts, and each stored file is scanned once.

### Historical stress-case timeout (diagnosis corrected above)

The separate opt-in WebKit 1 GB test saved the archive and read it far enough to show the Open confirmation, but restore/reload did not complete within the four-minute test timeout. The trace was subsequently inspected: the open was refused for insufficient quota, while the test incorrectly awaited a reload. Deleting databases and navigating away did not provide the fresh storage partition the test assumed. This diagnosis is superseded by the 500 MB follow-up above. No passing 1 GB WebKit restore or memory result is claimed; 1 GB is now outside the admitted project size.

```text
[safari] large-media: save and open a project containing a 1 GB video
Test timeout of 240000ms exceeded.
Error: page.waitForEvent: Test timeout of 240000ms exceeded.
waiting for event "load"
... Open project was clicked; waiting for the restored page to load.
```

Trace: `/tmp/posta-large-webkit-tests/manual-large-project-large-8eb1d-ect-containing-a-1-GB-video-safari/trace.zip`.

The recorded full Chromium failure, followed by a passing quota rerun:

```text
[chromium] when saving fails because storage is full,
a notice says so until a save goes through
Test timeout of 60000ms exceeded.
Error: locator.click: Test timeout of 60000ms exceeded.
waiting for [data-posta-slides] ... Carousel

Full run: 93 passed, 1 failed, 1 skipped
Final rerun: quota case passed; 1 GB Chromium save/restore passed (2 passed)
```

Full run artifacts: `/tmp/posta-full-chromium/`, `/tmp/posta-full-webkit/`.
Final targeted artifacts: `/tmp/posta-final-chromium-safety/`, `/tmp/posta-final-webkit-projects/`.

## Deliberate differences and remaining manual work

- Fingerprints also ignore panel placement, canvas viewport measurements and editor selection, because those are view changes. Content and canvas output size remain significant.
- Added atomic workspace replacement, cancellation of old save timers, idle-tab conflict notification and resuming saves on restore failure. These are needed to make replacement safe with asynchronous IndexedDB writes.
- Added a device-only first-work timestamp for the three-day browser-only reminder, alongside last-copy history.
- Checksum reads use 4 MB slices instead of a long Blob stream, to bound both native I/O and JavaScript work. Stored media remains uncompressed Blob parts; the reader also validates ZIP headers, every entry's CRC, and required media/dependency coverage.
- The owner subsequently confirmed 0.4.9.0; it is now registered and archived locally. Public deployment remains separate.
- The 1 GB automated check uses a real MP4 padded to 1 GB, kept in Uploaded media. It measures browser-process RSS and event-loop heartbeat. Native Chrome / Safari with Activity Monitor or Chrome Task Manager remain a separate manual check; no such manual result is claimed here.

## Screenshots

Screenshots from the browser checks are in `/tmp/posta-storage-review/chromium/` and `/tmp/posta-storage-review/safari/`:

- `browser-only.png`, `browser-only-warning.png`, `copy-saved.png`, `changed-since-copy.png`, `storage-almost-full.png`.
- `saving-copy.png` from the opt-in Chromium large-media check.
- `menu.png`, `open-confirm.png`, `error-dialog.png`, `storage.png`, `save-failed-notice.png`, `crash-screen.png`.

Open the Chromium screenshots:

[Browser only](/tmp/posta-storage-review/chromium/browser-only.png) · [Warning](/tmp/posta-storage-review/chromium/browser-only-warning.png) · [Copy saved](/tmp/posta-storage-review/chromium/copy-saved.png) · [Changed](/tmp/posta-storage-review/chromium/changed-since-copy.png) · [Saving](/tmp/posta-storage-review/chromium/saving-copy.png) · [Storage warning](/tmp/posta-storage-review/chromium/storage-almost-full.png)

[Menu](/tmp/posta-storage-review/chromium/menu.png) · [Open confirmation](/tmp/posta-storage-review/chromium/open-confirm.png) · [Error](/tmp/posta-storage-review/chromium/error-dialog.png) · [Storage](/tmp/posta-storage-review/chromium/storage.png) · [Save-failed notice](/tmp/posta-storage-review/chromium/save-failed-notice.png) · [Crash screen](/tmp/posta-storage-review/chromium/crash-screen.png)

## Hand-back checklist

- [x] Files added / changed and every Toolcraft change listed above.
- [x] Lint / typecheck / unit / build results recorded.
- [x] Both full browser suites run; failures and final reruns recorded accurately.
- [ ] Native Chrome / Safari near-limit manual check with Activity Monitor or Task Manager. The 498 MB boundary check passed in both engines; native browser manual memory checks remain pending.
- [x] Differences from the plan and outstanding work listed.
- [x] Screenshots of chip states, menu, confirmation, error, Storage, recovery notice and crash screen linked.
- [x] 0.4.9.0 changelog finalized, version registered and build frozen locally after owner confirmation. No commit or push was made.

## Draft changelog text

- **Save into one file.** Save or ⌘S / Ctrl+S chooses a `.posta` file the first time in browsers that support it, then replaces that same file on later saves. Save as… chooses a new destination. The saved timestamp and success message appear only after the file write finishes; cancelling or a failed write keeps the previous saved state. Safari and Firefox use Download a copy and show that its completion is unconfirmed.
- **A 500 MB project limit.** The limit covers the whole project, including all photos, videos, logos and uploaded fonts. Uploads count toward the same total; oversized project files are refused before opening. Remove unused media or use smaller files to stay within the limit.
- **Your project in a file.** Save in the Posta menu, or ⌘S / Ctrl+S, writes an editable `.posta` file with slides, media, logos and uploaded fonts. Download a copy is also available. Open project, ⌘O / Ctrl+O or a project-file drop checks it and offers to save your current work before replacing it. Older project files still open. Installed fonts stay on your computer.
- **Know where your work is.** A chip beside the version shows whether your work is only in this browser, matches your last confirmed file save or has changed since. A download request is never treated as proof that a file was saved. It reminds you after an upload or several days without a current copy. Moving the canvas view doesn't count as an edit.
- **A way out when saving fails.** Save a copy is available on the save-failed notice and crash screen, including the latest edits that couldn't be saved in the browser.
- **See space before it runs out.** Storage in the Posta menu shows the browser's space allowance, whether it agreed to keep your data and this project's media size. Uploads and project opens check that they fit before storing files; the chip warns when storage is almost full.
- **Large media stays in files.** Project files are built from Blob parts and opened with file slices, avoiding a whole-project byte buffer. Files above the ZIP format's 4 GB limit explain how to make the project smaller.
# Audit follow-up — 2026-11-03

The public-launch audit findings are now implemented: live file-save status, bounded worker decompression and hashing, chunked private-browser storage, safe deleted-file cleanup, durable/other-tab protection, and reuse of matching restore resources. Cleanup preserves every current library file, including media not placed on a slide. See [public-launch-audit.md](public-launch-audit.md#resolution--2026-11-03) for the final changes, measurements, validation counts and limitations. The 500 MB limit is a project-size budget, not a browser RAM guarantee.

