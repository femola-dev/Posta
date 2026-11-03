# Public launch readiness audit — 2026-11-03

Scope: current local working tree, with one functionality/data-safety agent and one performance agent. The review used source inspection, controlled storage failures, bounded archive-validation diagnostics, and ordinary upload/save/open workflows in Chromium and Playwright WebKit. No production code was changed or deployed during this audit.

The table below records the original findings. The fixes and their validation are recorded under “Resolution” at the end; production code was changed during that follow-up implementation.

## Findings

| ID | Severity | Trigger and observation | Improvement | Launch priority |
| --- | --- | --- | --- | --- |
| F1 | P1 — high | After a confirmed project-file save, fail subsequent workspace writes with `QuotaExceededError`, then change Carousel to Story. The separate browser-storage error appears, but the file-save chip still says `Saved at…`, although the current fingerprint differs from the saved file. Reproduced in both engines. | Subscribe the file-copy comparison to live edits independently of successful browser persistence. Mark changes immediately, including while a write is pending or failed. | Fix before launch. |
| F2 | P1 — high | A 32,875-byte malformed ZIP declaring one expanded byte caused a 33,554,432-byte Blob allocation before rejection. The declared-size preflight does not bound actual inflation. Larger exhaustion tests were deliberately not attempted. | Bound decompression output while it is produced; abort on declared-size/project-budget violations. Run expensive decompression outside the UI thread. | Fix before launch. |
| PERF1 | P2 — medium | A valid 498 MB MP4 uploaded through the real UI caused approximately 1.60 GB extra sampled Chromium browser-process RSS at peak. Memory subsequently fell; no crash was observed. WebKit upload had an 856 ms maximum heartbeat gap. | Hash incrementally with bounded buffers in a worker, reduce full-file copies, and verify on machines with less memory. Preserve stable resource hashes. | Improve before broad video-heavy use. |
| S1 | P2 — medium | Deleting a 36,173-byte photo changed live assets/project bytes from 1/36,173 to 0/0, but the repository still returned the Blob after 1.5 seconds and after a reload plus 2 seconds, in both engines. Undo/redo intentionally retain media refs. This is a demonstrated failure to reclaim promptly, not proof of a permanent leak. | Add a cleanup flow showing reclaimable bytes and any undo history that must be discarded. Trigger safe collection after history is released and on startup even for an empty library. Preserve current work and other live tabs. | Recommended before launch. |
| S2 | P2 — medium | The 500 MB limit applies to the current project/archive, while browser usage can also include retained history, font caches and staging. Opening a project currently stages all incoming resources, even matching ones already present. | Show current-project bytes separately from total browser usage and reclaimable bytes. Avoid duplicate staging where safely possible, retain room for replacement, and explain insufficient-space recovery. | Recommended before launch. |

P1 means a high-impact correctness or robustness issue to resolve before release. P2 means a material improvement; the observed result alone does not establish a crash or data loss.

## Evidence and code

- F1: `src/app/SaveStatus.tsx:23` returns before updating the workspace whenever browser persistence is not successful. Evidence: `/tmp/posta-audit-functionality/stale-status.json`, `stale-status-webkit.json`, and `stale-saved-status.png`.
- F2: `src/posta/project-file.ts:174` calls `inflateSync` without an output bound, then checks size at line 175. Evidence: `/tmp/posta-audit-functionality/forged-size.json` and `archive.cjs`.
- PERF1: `src/toolcraft/runtime/source-assets/media-resource-ref.ts:21` reads the complete Blob into an ArrayBuffer before the native digest. Evidence: `/tmp/posta-audit-performance/results.json` and `audit.mjs`. Full-file hashing is a plausible contributor; the process measurement does not isolate every allocation.
- S1: `src/toolcraft/runtime/source-assets/repository/resource-reachability.ts:139` includes undo/redo media. Collection is invoked on import/hydration paths. Evidence: `/tmp/posta-audit-performance/delete-results.json` and `delete.mjs`.
- S2: `src/app/project-transfer.ts` calculates project size from current workspace resources and stages every incoming restore resource. The quota preflight therefore reflects temporary writes; this was not classified as an incorrect quota check.

## Performance measurements

One run per engine, fresh automated profiles, local development server. The input was a valid small H.264 fixture padded with a standard MP4 free box to 498,000,000 bytes. This measures file handling, hashing and archive work; it does not represent decoding a long or high-resolution 498 MB video. Timing is diagnostic, not a production-device benchmark.

| Operation | Chromium | WebKit |
| --- | --- | --- |
| Upload until persisted | 1.06 s | 4.93 s |
| Largest heartbeat gap during upload (20 ms timer) | 256 ms | 856 ms |
| First manual project download | 2.08 s | 6.27 s |
| Second manual project download | 1.60 s | 5.99 s |
| Largest heartbeat gap during those saves | 39 ms | 345 ms |
| Open project in a fresh profile, including reload | 1.78 s | 7.51 s |

Both fresh-profile opens restored the expected media asset. Open-operation heartbeat gaps were 26 ms before reload / 465 ms during the new page startup in Chromium, and 588 ms / 233 ms respectively in WebKit. Evidence: `/tmp/posta-audit-performance/open-results.json`.

Chromium sampled descendant-process RSS rose from 680 MB to a peak of 2.277 GB (decimal units); it later fell to approximately 657 MB after the second save. This does not demonstrate a sustained memory leak. WebKit memory is unmeasured: its macOS WebContent/GPU XPC processes were outside the sampled descendant tree. Native Safari memory verification remains necessary.

## Browser-storage guidance

Posta's IndexedDB data is an automatic local working copy. Its size is mainly determined by uploaded media, particularly video. Text and layout metadata are much smaller in ordinary projects. A saved `.posta` file is a separate, portable copy; saving it does not clear the browser copy or provide cloud sync.

The current code already requests persistent storage on first upload/open, checks estimated space before imports/restores, catches failed workspace saves, warns about storage pressure, and enforces a 500 MB current-project limit. These reduce risk but cannot reserve free disk space or stop someone explicitly clearing site data.

The audit recommended a cleanup action, separate project/browser/reclaimable bytes, room for temporary writes, and correct unsaved-status behavior. Those changes are implemented in the resolution below. Saving a backup and clearing local work remain distinct, explicit actions.

Browser quotas are upper bounds rather than guaranteed available disk space. Persistent storage protects against automatic eviction when granted; it does not protect against user deletion. Private browsing normally discards its storage when the session ends. See [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) and [MDN storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

## Original audit validation and limits

- Parent checks: lint, TypeScript, and all 168 unit tests in 30 files passed.
- Functionality agent: all 21 focused Chromium save/safety regression tests passed, including overwrite/reload, cancellation, delayed close, failed writes/restores, fallback downloads, live text, quota recovery, migration, complete restoration, cap enforcement, and another tab pausing during replacement.
- Newly reproduced F1: Chromium and WebKit, using controlled save handles. The WebKit test used a mocked picker because it does not support the native chosen-file API.
- Performance agent: actual UI upload, repeated fallback downloads, successful fresh-profile project opening in Chromium/WebKit, plus media deletion/reload checks.
- No verified cross-tab fault. No observed crash in the valid-file measurements.
- Actual operating-system save dialogs, the full browser matrix (including Firefox), lower-memory hardware and native Safari memory were not certified by this audit. Full release browser suites should run after fixes.

Diagnostics live under `/tmp/posta-audit-functionality` and `/tmp/posta-audit-performance`; these temporary files are not committed artifacts. Temporary large media/archive files were removed, isolated servers stopped, and audit browser profiles closed.

## Resolution — 2026-11-03

| Finding | Implemented change |
| --- | --- |
| F1 | The file-save chip subscribes to live authored state, independently of browser persistence. Typing/drag updates are coalesced into an animation frame; ordinary playback and canvas movement do not trigger workspace comparisons. Confirmed file timestamps still change only after a completed file write. |
| F2 | Compressed entries are expanded incrementally with an actual output counter. Only 1 KB of compressed input enters the decoder at a time, bounding temporary decoder growth even when ZIP headers lie. Oversized/mismatched output is rejected immediately. Expensive expansion uses a module worker; the fallback yields to the UI. The writer also checks the expanded project budget so its own archives remain reopenable. |
| PERF1 | Large uploads retain the existing SHA-256 identifiers while hashing 4 MB slices in a worker. Byte buffers transfer one at a time with acknowledgement, progress and cancellation; no complete source Blob is posted to the worker. Private-storage byte fallback is chunked too, with cursor-based commit and collection instead of loading every byte row with getAll. |
| S1 | Storage offers a reclaimable-byte preview and explicit confirmation before clearing Undo/Redo. Every current library asset remains a root, including unplaced media. Collection also protects presentation/import owners, other tabs, dependencies and the last durable workspace. A separate durable cache prevents failed workspace writes from releasing the previous save's media. Startup and media/history changes schedule safe collection; Web Locks identify closed owners without waiting for an obsolete heartbeat. |
| S2 | Storage separates current project size (including workspace/settings), estimated total browser usage and reclaimable deleted bytes. Project size and matching-file checks can read descriptors without assembling chunked media. Restores stage only new/mismatched resources, reserve space for metadata, and explain how to recover from insufficient space. |

Private-browser chunk descriptors are internal repository storage; project-file format and workspace model are unchanged. Legacy Blob and single-byte-array records remain readable, and exporting a chunked file produces one ordinary project resource. Cleanup follows descriptor ownership and removes the corresponding byte rows too. Stored descriptors also publish ordinary dependency edges to their chunks, so collectors in still-open older tabs protect the bytes; public reads expose only the original source dependencies. Browsers without reliable owner-liveness information retain unknown ownership conservatively.

Follow-up profiling found a second WebKit issue beyond hashing: its Blob-storage fallback read a complete 498 MB ArrayBuffer and synchronously cloned it into IndexedDB. The fallback now uses byte rows of at most 4 MB. A controlled 498 MB comparison measured no whole-file reads in either fixed upload path; maximum app heartbeat gaps were 63 ms in Chromium and 37 ms in WebKit. These exclude Playwright file-selection injection time. Evidence: `/tmp/posta-audit-fixes-performance/compare-import-results.json`; its native comparison branch intentionally retains the former native hashing path for comparison, while both branches use the fixed repository.

The Chromium controlled comparison's peak descendant-process RSS growth was approximately 1.19 GB with worker hashing versus 1.68 GB with whole-file native hashing. Native browser/file I/O still consumes substantial memory at 498 MB; the 500 MB project cap is not a RAM guarantee. WebKit RSS remains unmeasured for the XPC-process reason above. The input still uses a small valid clip padded with an MP4 free box, so this does not establish long/high-resolution decoding performance.

Final 498 MB whole-workflow measurements (`/tmp/posta-audit-fixes-performance/results.json` and `open-results.json`):

| Operation | Chromium | WebKit |
| --- | --- | --- |
| Actual UI upload through browser persistence | 2.55 s / 75 ms maximum gap | 4.07 s / 31 ms maximum gap |
| First / second project download | 1.80 / 1.44 s | 5.04 / 4.95 s |
| Maximum gap during those downloads | 36 / 29 ms | 32 / 36 ms |
| Fresh-profile project open, including reload | 1.83 s | 6.39 s |
| Open gap before reload / new-page startup | 27 / 466 ms | 34 / 108 ms |

All uploads, saves and opens succeeded. The complete Chromium upload-plus-two-saves run peaked at about 1.49 GB RSS growth; this includes native file/storage work and demonstrates measurement variability rather than a memory ceiling. The controlled import figures above isolate the hashing comparison. Production-preview checks also passed in both engines under the deployed CSP, exercising built hashing/decompression workers, forced chunked fallback, byte-exact export and recompressed-project restore (`production-smoke-results.json`).

New regression coverage includes stale saved status during quota failures; bounded forged-size rejection; stable incremental digests; cancellation; unplaced-library preservation; startup reclamation; durable-save and other-tab protection; matching-resource reuse; worker expansion; chunked fallback export/cleanup; and partial-write rollback.

Final validation:

- Lint, TypeScript/build, whitespace checks and all **173 unit tests in 31 files passed**. Build retains the existing large-chunk advisory.
- Full WebKit run: **111 passed, 2 skipped** (native chosen-file handles unsupported; opt-in large-project test separately exercised by the diagnostics).
- Full Chromium run: **111 passed, 1 skipped, 1 interrupted**. Trace shows the development page reloaded midway through opening the editor for the text-export case, before reaching its export action. That exact case then passed **3 consecutive isolated reruns** with the workspace held stable. This is not recorded as an uninterrupted full-suite pass.
- After the final older-tab dependency safeguard, all **10 storage/worker regression cases passed again in each engine**, including chunked export/cleanup and partial-write rollback. No failing product regression remains from the audit checks.
- Production CSP checks and near-500 MB measurements passed as detailed above. Native Safari RAM, lower-memory hardware and long/high-resolution decode workloads remain outside the measurements.
- Final evidence directories: `/tmp/posta-audit-fixes-full-chromium`, `/tmp/posta-audit-fixes-full-webkit`, `/tmp/posta-audit-fixes-text-rerun`, `/tmp/posta-audit-fixes-final-storage-chromium`, `/tmp/posta-audit-fixes-final-storage-webkit`, and `/tmp/posta-audit-fixes-performance`. Generated large files were removed and the isolated diagnostic/preview servers stopped.

All five original findings have implemented fixes and regression coverage. The owner confirmed **0.4.9.0** on 2026-11-03. It is registered in versions.ts, its changelog is finalized, and its local frozen build is at `public/builds/v0.4.9.0/`. Frozen-origin checks passed in Chromium and WebKit: correct version, hashing/decompression worker paths, byte-exact project export and compressed-project restore. A local Vite directory redirect keeps reload/Open project on the frozen editor instead of falling through to the landing page; only archive entries actually present in the served files are redirected. Evidence: `/tmp/posta-audit-fixes-performance/frozen-smoke-results.json`. No commit, push or deployment was performed.
