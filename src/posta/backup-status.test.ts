import { describe, expect, it } from "vitest";
import { backupStatus, readLastCopy, workFingerprint } from "./backup-status";
const base = { fingerprint: "now", firstWorkAt: "2026-10-31T12:00:00Z", hasUploads: false, isDefault: false, lastCopy: null, now: new Date("2026-11-02T12:00:00Z"), storageFull: false };
describe("copy status", () => {
  it("shows untouched work as not saved, never hidden, and prioritizes low storage", () => {
    expect(backupStatus({ ...base, isDefault: true })).toEqual({ text: "File not saved", warning: false });
    expect(backupStatus({ ...base, isDefault: true, storageFull: true })).toMatchObject({ text: "Storage almost full", warning: true, storage: true });
  });
  it("warns about browser-only work after three days or the first upload", () => {
    expect(backupStatus(base)).toEqual({ text: "File not saved", warning: false });
    expect(backupStatus({ ...base, hasUploads: true })?.warning).toBe(true);
    expect(backupStatus({ ...base, firstWorkAt: "2026-10-30T12:00:00Z" })?.warning).toBe(true);
  });
  it("shows the time for today's matching copy and date for older copies", () => {
    const today = backupStatus({ ...base, lastCopy: { at: "2026-11-02T11:00:00Z", fingerprint: "now" } });
    expect(today?.text).toMatch(/^Last saved \d{1,2}:\d{2}(am|pm)$/u);
    expect(today).toMatchObject({ saved: true, warning: false });
    expect(backupStatus({ ...base, lastCopy: { at: "2026-10-12T12:00:00Z", fingerprint: "now" } })).toEqual({ text: "Last saved Oct 12", warning: false, saved: true });
  });
  it("warns after three days when the copy is behind", () => {
    expect(backupStatus({ ...base, lastCopy: { at: "2026-10-31T12:00:00Z", fingerprint: "before" } })).toEqual({ text: "Unsaved changes", warning: false });
    expect(backupStatus({ ...base, lastCopy: { at: "2026-10-30T12:00:00Z", fingerprint: "before" } })?.warning).toBe(true);
  });
  it("ignores zoom and pan but detects edits, independent of JSON key order", () => {
    const workspace = { version: 0, state: { values: { text: "hello" }, canvas: { zoom: 50, offset: { x: 0, y: 0 }, size: { width: 100, height: 200 } } } };
    expect(workFingerprint(workspace)).toBe(workFingerprint({ ...workspace, state: { ...workspace.state, canvas: { ...workspace.state.canvas, zoom: 100, offset: { x: 300, y: -60 } } } }));
    expect(workFingerprint(workspace)).not.toBe(workFingerprint({ ...workspace, state: { ...workspace.state, values: { text: "edited" } } }));
    expect(workFingerprint({ state: { values: { a: 1, b: 2 } }, version: 0 })).toBe(workFingerprint({ version: 0, state: { values: { b: 2, a: 1 } } }));
  });
  it("discards legacy download-click claims and accepts confirmed writes", () => {
    const old = { at: "2026-11-02T11:00:00Z", fingerprint: "same" };
    expect(readLastCopy({ getItem: () => JSON.stringify(old) })).toBeNull();
    expect(readLastCopy({ getItem: () => JSON.stringify({ ...old, verified: true, source: "file" }) })).toMatchObject({ ...old, source: "file" });
    expect(backupStatus({ ...base, isDefault: true, lastCopy: { at: old.at, fingerprint: "now" } })?.text).toMatch(/^Last saved/u);
  });
  it("a download is never a save: it reads Downloaded, then Unsaved changes after an edit", () => {
    const downloaded = backupStatus({ ...base, lastDownload: { at: "2026-11-02T11:00:00Z", fingerprint: "now" } });
    expect(downloaded?.text).toMatch(/^Downloaded \d{1,2}:\d{2}(am|pm)$/u);
    expect(downloaded?.saved).toBeUndefined();
    expect(backupStatus({ ...base, lastDownload: { at: "2026-11-02T11:00:00Z", fingerprint: "before" } })?.text).toBe("Unsaved changes");
    // A later confirmed save wins over an earlier download, and the other way round.
    const copy = { at: "2026-11-02T11:30:00Z", fingerprint: "now" };
    expect(backupStatus({ ...base, lastCopy: copy, lastDownload: { at: "2026-11-02T11:00:00Z", fingerprint: "now" } })?.saved).toBe(true);
    expect(backupStatus({ ...base, lastCopy: copy, lastDownload: { at: "2026-11-02T11:45:00Z", fingerprint: "now" } })?.text).toMatch(/^Downloaded/u);
  });
});
