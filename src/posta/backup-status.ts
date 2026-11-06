// Copy history describes this browser. Time is passed to the pure status
// function so reminders don't depend on timers or browser storage in tests.
import { bytesToHex, sha256 } from "@/toolcraft/runtime/source-assets/sha256";
import { record } from "./read-values";
import { backupStartedKey, documentNameKey, lastCopyKey, lastDownloadKey } from "./work-settings";

export type LastCopy = Readonly<{ at: string; fingerprint: string; source?: "file" | "opened" }>;
/** A download Posta started: the browser can't say whether it was kept, so it never counts as saved. */
export type LastDownload = Readonly<{ at: string; fingerprint: string }>;
/** `saved`: a confirmed save matches the work, so ⌘S has nothing to do. */
export type BackupStatus = Readonly<{ text: string; warning: boolean; storage?: boolean; saved?: boolean }>;
const threeDays = 3 * 24 * 60 * 60 * 1000;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]));
  return value;
}

export function workFingerprint(workspace: unknown): string {
  const root = record(workspace), state = { ...record(root.state) }, canvas = { ...record(state.canvas) };
  delete canvas.zoom;
  delete canvas.offset;
  delete canvas.viewport;
  state.canvas = canvas;
  // Panel positions and selection are UI state too; reopening a panel should
  // not turn a safe copy into a reminder to save it again.
  delete state.panels;
  const values = { ...record(state.values) };
  delete values["editor.selection"];
  state.values = values;
  const bytes = new TextEncoder().encode(JSON.stringify(canonical({ ...root, state })));
  return bytesToHex(sha256(bytes));
}

/** "2:45pm" today, "Nov 3" on another day. */
function when(at: string, now: Date): string {
  const date = new Date(at);
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(" ", "").toLowerCase()
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function backupStatus({ fingerprint, firstWorkAt, hasUploads, isDefault, lastCopy, lastDownload = null, now, storageFull }: {
  fingerprint: string; firstWorkAt: string | null; hasUploads: boolean; isDefault: boolean; lastCopy: LastCopy | null; lastDownload?: LastDownload | null; now: Date; storageFull: boolean;
}): BackupStatus | null {
  if (storageFull) return { text: "Storage almost full", warning: true, storage: true };
  // The chip is always there: a fresh, untouched project says so too, so Save
  // is one click away from the first moment.
  if (isDefault && !lastCopy && !lastDownload) return { text: "File not saved", warning: false };
  const stale = (at: string) => now.getTime() - Date.parse(at) >= threeDays;
  // The newer of a confirmed save and a download describes the work.
  const download = lastDownload && (!lastCopy || Date.parse(lastDownload.at) > Date.parse(lastCopy.at)) ? lastDownload : null;
  if (download) {
    if (download.fingerprint === fingerprint) return { text: `Downloaded ${when(download.at, now)}`, warning: false };
    return { text: "Unsaved changes", warning: hasUploads || stale(download.at) };
  }
  if (!lastCopy) return { text: "File not saved", warning: hasUploads || (!!firstWorkAt && stale(firstWorkAt)) };
  if (lastCopy.fingerprint === fingerprint) return { text: `Last saved ${when(lastCopy.at, now)}`, warning: false, saved: true };
  return { text: "Unsaved changes", warning: stale(lastCopy.at) };
}

export function readLastCopy(storage: Pick<Storage, "getItem">): LastCopy | null {
  try {
    const value = record(JSON.parse(storage.getItem(lastCopyKey) ?? "null"));
    // Old entries were recorded on a download-link click, which did not prove
    // the Save dialog was accepted. Only trust confirmed writes / opened files.
    return value.verified === true && typeof value.at === "string" && Number.isFinite(Date.parse(value.at)) && typeof value.fingerprint === "string" ? { at: value.at, fingerprint: value.fingerprint, source: value.source === "file" ? "file" : "opened" } : null;
  } catch { return null; }
}
export function recordLastCopy(workspace: unknown, at = new Date(), source: "file" | "opened" = "opened"): void {
  const copy: LastCopy = { at: at.toISOString(), fingerprint: workFingerprint(workspace), source };
  try { localStorage.setItem(lastCopyKey, JSON.stringify({ ...copy, verified: true })); } catch { /* The confirmed file write still counts in this tab. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("posta-copy-saved", { detail: copy }));
}
export function firstWorkAt(): string | null {
  try {
    let at = localStorage.getItem(backupStartedKey);
    if (!at) { at = new Date().toISOString(); localStorage.setItem(backupStartedKey, at); }
    return at;
  } catch { return null; }
}

export function readLastDownload(storage: Pick<Storage, "getItem">): LastDownload | null {
  try {
    const value = record(JSON.parse(storage.getItem(lastDownloadKey) ?? "null"));
    return typeof value.at === "string" && Number.isFinite(Date.parse(value.at)) && typeof value.fingerprint === "string" ? { at: value.at, fingerprint: value.fingerprint } : null;
  } catch { return null; }
}
export function recordLastDownload(workspace: unknown, at = new Date()): void {
  const download: LastDownload = { at: at.toISOString(), fingerprint: workFingerprint(workspace) };
  try { localStorage.setItem(lastDownloadKey, JSON.stringify(download)); } catch { /* Shown in this tab only. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("posta-copy-downloaded", { detail: download }));
}
export function clearLastDownload(): void {
  try { localStorage.removeItem(lastDownloadKey); } catch { /* Nothing stored. */ }
}

/** The project file's name, shown on the File menu chip: the file saved to, downloaded or opened. */
export function readDocumentName(): string | null {
  try { return localStorage.getItem(documentNameKey); } catch { return null; }
}
export function recordDocumentName(name: string): void {
  try { localStorage.setItem(documentNameKey, name); } catch { /* Shown in this tab only. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("posta-document-name", { detail: name }));
}
