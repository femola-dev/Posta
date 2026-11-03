// Copy history describes this browser. Time is passed to the pure status
// function so reminders don't depend on timers or browser storage in tests.
import { bytesToHex, sha256 } from "@/toolcraft/runtime/source-assets/sha256";
import { record } from "./read-values";
import { backupStartedKey, lastCopyKey } from "./work-settings";

export type LastCopy = Readonly<{ at: string; fingerprint: string; source?: "file" | "opened" }>;
export type BackupStatus = Readonly<{ text: string; warning: boolean; storage?: boolean }>;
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

export function backupStatus({ fingerprint, firstWorkAt, hasUploads, isDefault, lastCopy, now, storageFull }: {
  fingerprint: string; firstWorkAt: string | null; hasUploads: boolean; isDefault: boolean; lastCopy: LastCopy | null; now: Date; storageFull: boolean;
}): BackupStatus | null {
  if (storageFull) return { text: "Storage almost full", warning: true, storage: true };
  if (isDefault && !lastCopy) return null;
  if (!lastCopy) return { text: "Only in this browser", warning: hasUploads || (!!firstWorkAt && now.getTime() - Date.parse(firstWorkAt) >= threeDays) };
  const date = new Date(lastCopy.at);
  const short = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (lastCopy.fingerprint === fingerprint) {
    const today = date.toDateString() === now.toDateString();
    return { text: `Saved ${today ? `at ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : short}`, warning: false };
  }
  return { text: `Changed since last save · ${short}`, warning: now.getTime() - date.getTime() >= threeDays };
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
