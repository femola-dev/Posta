# Saving and moving work — redesign (2026-10-30)

A proposal for bringing back project files, paused in v0.4.4.0. It starts from what went wrong before ([project-backup-log.md](project-backup-log.md), "What to rethink") and from the PRD's storage risk ("request persistent storage, warn when quota is low, and offer a backup that exports the project as one bundle file"). Nothing here is built yet; the owner's decisions are at the end.

## What has to be true at launch

1. **Work survives the browser.** Clearing site data, eviction, or Safari clearing a site's storage after days without a visit doesn't take the only copy.
2. **Work moves.** The deployed site starts empty on a new device or browser; there is a way to bring work in.
3. **Backup and restore ship together**, from the same place.
4. **People find it without something going wrong first**: not only in the version menu, the crash screen and the "can't save" notice.
5. **Space problems are seen before a save fails.**

Already fixed since the pause, and kept: the workspace is in IndexedDB (no 5 MB cap), blocked storage is reported on open, closing with unsaved changes asks first, the notice is readable, persistent storage is requested on the first upload.

## The idea: the browser is the working copy, the file is yours

Posta keeps saving every edit in the browser, as now. On top of that, a **project file** is the copy the user owns: it can be kept, moved to another device, and opened in any browser. Posta shows at all times whether the work exists anywhere outside the browser.

### Where it shows

- **A save status next to the version chip**, always visible:
  - "Only in this browser" (nothing saved to a file yet, or never) — clicking it saves a file.
  - "Saved to file · 2 min ago" (Chrome family, saving to a file on disk).
  - "Last copy Oct 12" when edits have been made since the last downloaded copy (Safari, Firefox).
- **Keyboard:** ⌘S saves (picks a place the first time), ⌘O opens. These are what people already try.
- **Posta menu:** Save to file… / Save a copy, Open project…, Storage.
- **When something goes wrong:** the "can't save" notice and the crash screen offer **Save a copy**, as before 0.4.4.0.

### Saving

**Chrome, Edge, Arc, Dia (File System Access API, as the export folder already uses; phase 2, after launch):** the first ⌘S asks where to save `Name.posta`; after that Posta writes to that file by itself a few seconds after edits stop, and when the tab is hidden. After a browser restart the browser asks once to allow it again, on the next click (same pattern as `export-folder.ts`). This is how Figma/Excalidraw-style desktop web apps feel: the file on disk is up to date without thinking about it.

**Safari, Firefox (no write access to files), and every browser at launch:** ⌘S downloads a copy (`Name.posta`). The save status turns into "Last copy Oct 12" once there are newer edits, and after a few days with unsaved-to-file edits it says so more plainly. Safari is the higher risk: it can clear a site's storage after days without a visit, so the reminder matters most there.

Both are feature-detected, so a browser without the API (or with it turned off) gets the download path.

### Opening

⌘O or Open project… accepts a `.posta` file. It checks the file first (same errors as before: not a project, newer Posta, damaged, missing media), then opens it. What happens to the current work depends on question 1 below.

### Space

- **Storage** in the Posta menu shows `navigator.storage.estimate()`: "Using 1.4 GB of about 60 GB this browser allows", whether the browser has agreed to keep it (`persisted()`), and the media using the most space, with unused files marked so they can be removed.
- **Before an import**, Posta checks the file fits. If not, it says so then ("This 2.1 GB video doesn't fit in the space this browser allows…") instead of failing on the next save.
- **At about 80 % used**, the save status warns once.

## The file

`.posta` stays a zip (Safari unpacks downloaded `.zip` files), with a new layout:

```
project.json        format "posta-project", formatVersion 2, postaVersion, savedAt,
                    workspace ({ version, state }), settings, resources
media/<sha256>.<ext>  photos, videos, logos, uploaded fonts — named by content, so a
                      file used on several slides is stored once
```

Fonts installed on the computer aren't included (decision 3). When a project opens and one of its installed fonts is missing on this device, Posta says which, as it does for any missing font.

- Media is stored uncompressed, as before. The zip is **built as a Blob of parts**, streaming each stored file from IndexedDB, so a project with long videos is never held in memory whole (the old `zipSync` was).
- A zip can't be updated in place, so each autosave rewrites the whole file, videos included. To keep that cheap, Posta waits until edits stop and writes at most once every ~10 s.
- **Old files open.** formatVersion 1 files from v0.3.x–0.4.3.0 still open; their workspace goes through `deck-migrations.ts` like any saved work.

## What happens to the code

- `project-file.ts` comes back from `392ff45` and grows format 2 (content-hash names, fonts, streaming writer). Framework-independent, unit-tested like before.
- `project-transfer.ts` comes back, reading the workspace from `posta-workspace` (IndexedDB) instead of localStorage.
- New: a small file-saving module next to `export-folder.ts` (save handle in IndexedDB, permission on click, debounced writes).
- The save status, ⌘S/⌘O and the Storage popover are new UI; they need a Figma frame first.
- `e2e/project-safety.spec.ts` comes back (download → clear storage → open; bad file; storage full; crash), in Chromium and WebKit.

## Phases

1. **Launch:** save a copy and open (every browser), the save status, ⌘S/⌘O, Save a copy on the notice and crash screen, the Storage popover and the import check. A minor release.
2. **After launch:** autosave to a file on disk in the Chrome family (decision 2).
3. **Not planned:** several projects in one browser (decision 1).

## Decisions (owner, 2026-10-30)

1. **One workspace per browser.** Opening a file replaces the current work, after "Save a copy of your current work first?". A project list is not planned for launch.
2. **Downloads first.** At launch, Save a copy downloads a `.posta` file in every browser. Autosave to a file on disk in the Chrome family comes after launch (phase 2).
3. **Installed fonts stay out of the file**, as before: only their names are saved, and the other device needs them installed. Uploaded fonts are in the file.
4. **The save status is in the top bar**, next to the version chip.
