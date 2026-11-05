import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { deflateSync } from "fflate";
import { expect, test, type Page } from "@playwright/test";
import { fixtures, openMediaLibrary, openPosta, readSavedWorkspace, uploadSlide as uploadToSlide } from "./posta-test-helpers";

async function uploadSlide(page: Page, number: number, path: string) {
  await uploadToSlide(page, number, path);
  await expect.poll(async () => (await assets(page)).some((asset) => asset.fileName === path.split("/").pop())).toBe(true);
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
}

type Asset = { fileName: string; resourceRef: string };
async function assets(page: Page): Promise<Asset[]> { return JSON.parse(await readSavedWorkspace(page)).state.mediaAssets; }
async function entryBytes(page: Page, ref: string): Promise<number> {
  return page.evaluate(async (ref) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open("toolcraft-binary-assets"); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const entry = await new Promise<{ blob?: Blob; bytes?: Uint8Array; byteLength?: number } | undefined>((resolve, reject) => {
        const request = db.transaction("entries").objectStore("entries").get(ref);
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      return entry?.blob?.size ?? entry?.bytes?.length ?? entry?.byteLength ?? 0;
    } finally { db.close(); }
  }, ref);
}
async function deleteFile(page: Page, name: string) {
  await openMediaLibrary(page);
  await page.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  await page.getByRole("group", { name: `Delete ${name}?`, exact: true }).getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Close media library" }).click();
  await expect.poll(async () => (await assets(page)).some((asset) => asset.fileName === name)).toBe(false);
}
async function storagePanel(page: Page) {
  await page.getByRole("button", { name: /^File menu/u }).click();
  await page.getByRole("menuitem", { name: "Storage…", exact: true }).click();
  return page.getByRole("dialog", { name: "Storage", exact: true });
}

test("cleanup keeps unplaced library media and confirms discarding deleted-file Undo", async ({ page }) => {
  await openPosta(page);
  await uploadSlide(page, 1, fixtures.photo);
  const keep = (await assets(page))[0]!;
  // Remove just the placement. The file is intentionally pending reuse.
  await page.locator("[data-posta-media-frame]").click(); await page.keyboard.press("Delete");
  await expect(page.locator("[data-posta-media-frame]")).toHaveCount(0);
  await openMediaLibrary(page);
  await expect(page.getByRole("dialog", { name: "Uploaded media" })).toContainText("Not on a slide");
  await page.getByRole("button", { name: "Close media library" }).click();
  await uploadSlide(page, 1, fixtures.clip);
  const deleted = (await assets(page)).find((asset) => asset.fileName === "posta-clip-h264.mp4")!;
  await deleteFile(page, deleted.fileName);
  expect(await entryBytes(page, deleted.resourceRef)).toBeGreaterThan(0);
  const tray = await storagePanel(page);
  await expect(tray.getByRole("img", { name: /^Browser storage:/u })).toBeVisible();
  const clean = tray.getByRole("button", { name: "Free up deleted files", exact: true });
  await expect(clean).toBeEnabled(); await clean.click();
  const question = page.getByRole("dialog", { name: "Free up deleted files?", exact: true });
  await expect(question).toContainText("Undo and Redo history is cleared");
  await question.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await entryBytes(page, deleted.resourceRef)).toBeGreaterThan(0);
  await clean.click(); await question.getByRole("button", { name: "Free up", exact: true }).click();
  await expect(tray.getByRole("status")).toContainText("Freed");
  expect(await entryBytes(page, deleted.resourceRef)).toBe(0);
  expect(await entryBytes(page, keep.resourceRef)).toBeGreaterThan(0);
  expect((await assets(page)).map((asset) => asset.fileName)).toEqual(["posta-photo.png"]);
  await tray.getByRole("button", { name: "Back to File menu" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  expect((await assets(page)).map((asset) => asset.fileName)).toEqual(["posta-photo.png"]);
});

test("startup reclaims deleted files after Undo has ended, including an empty library", async ({ page }) => {
  await openPosta(page); await uploadSlide(page, 1, fixtures.photo);
  const ref = (await assets(page))[0]!.resourceRef;
  await deleteFile(page, "posta-photo.png");
  expect(await entryBytes(page, ref)).toBeGreaterThan(0);
  await page.reload(); await page.locator("[data-posta-canvas]").waitFor();
  await expect.poll(() => entryBytes(page, ref), { timeout: 10_000 }).toBe(0);
});

test("failed browser persistence keeps the media needed by the last durable workspace", async ({ page }) => {
  await openPosta(page); await uploadSlide(page, 1, fixtures.photo);
  const ref = (await assets(page))[0]!.resourceRef;
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "workspace") throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await openMediaLibrary(page);
  await page.getByRole("button", { name: "Delete posta-photo.png", exact: true }).click();
  await page.getByRole("group", { name: "Delete posta-photo.png?", exact: true }).getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Close media library" }).click();
  await expect(page.locator('[data-toolcraft-persistence-notice="quota"]')).toBeVisible();
  const tray = await storagePanel(page);
  await expect(tray.getByRole("listitem").filter({ hasText: "Deleted files" })).toContainText("0 B");
  await expect(tray.getByRole("button", { name: "Free up deleted files", exact: true })).toBeDisabled();
  expect(await entryBytes(page, ref)).toBeGreaterThan(0);
  await page.reload(); await page.locator("[data-posta-canvas]").waitFor();
  await expect(page.locator("[data-posta-media-frame]")).toHaveCount(1);
  expect(await entryBytes(page, ref)).toBeGreaterThan(0);
});

test("cleanup protects another tab's media until that tab closes", async ({ page, context }) => {
  await openPosta(page); await uploadSlide(page, 1, fixtures.photo);
  const ref = (await assets(page))[0]!.resourceRef;
  const other = await context.newPage(); await openPosta(other);
  await expect(other.locator("[data-posta-media-frame]")).toHaveCount(1);
  await expect(other.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  // The most recently opened tab owns browser saving. The earlier tab keeps
  // its own copy of the media, even after being paused by the external write.
  await deleteFile(other, "posta-photo.png");
  const tray = await storagePanel(other);
  const clean = tray.getByRole("button", { name: "Free up deleted files", exact: true });
  await expect(tray.getByRole("listitem").filter({ hasText: "Deleted files" })).toContainText("0 B");
  await expect(clean).toBeDisabled();
  expect(await entryBytes(other, ref)).toBeGreaterThan(0);
  await page.close();
  await expect(clean).toBeEnabled({ timeout: 10_000 }); await clean.click();
  await other.getByRole("dialog", { name: "Free up deleted files?", exact: true }).getByRole("button", { name: "Free up", exact: true }).click();
  await expect.poll(() => entryBytes(other, ref)).toBe(0);
});

test("large media hashing in the worker preserves the existing resource digest", async ({ page }) => {
  await openPosta(page);
  const clip = readFileSync(fixtures.clip), free = Buffer.alloc(2 * 1024 * 1024);
  free.writeUInt32BE(free.length); free.write("free", 4);
  const buffer = Buffer.concat([clip, free]);
  const expected = `media:file:sha256:${createHash("sha256").update(buffer).digest("hex")}`;
  await page.locator("input[data-posta-media-input]").setInputFiles({ name: "worker-clip.mp4", mimeType: "video/mp4", buffer });
  await expect.poll(async () => (await assets(page)).find((asset) => asset.fileName === "worker-clip.mp4")?.resourceRef).toBe(expected);
});

test("Cancel stops hashing and does not add a partially imported file", async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    const probe = { held: false, terminated: 0 };
    Object.defineProperty(window, "hashProbe", { value: probe });
    Object.defineProperty(window, "Worker", { value: class extends NativeWorker {
      hashing: boolean;
      constructor(url: string | URL, options?: WorkerOptions) { super(url, options); this.hashing = String(url).includes("blob-sha256.worker"); }
      override postMessage(message: unknown, transfer: Transferable[] = []) {
        if (this.hashing) { probe.held = true; return; }
        super.postMessage(message, transfer);
      }
      override terminate() { if (this.hashing) probe.terminated++; super.terminate(); }
    } });
  });
  await openPosta(page);
  const clip = readFileSync(fixtures.clip), free = Buffer.alloc(2 * 1024 * 1024);
  free.writeUInt32BE(free.length); free.write("free", 4);
  await page.locator("input[data-posta-media-input]").setInputFiles({ name: "cancelled.mp4", mimeType: "video/mp4", buffer: Buffer.concat([clip, free]) });
  await expect.poll(() => page.evaluate(() => (window as unknown as { hashProbe: { held: boolean } }).hashProbe.held)).toBe(true);
  const library = page.getByRole("dialog", { name: "Uploaded media", exact: true });
  await library.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(library.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { hashProbe: { terminated: number } }).hashProbe.terminated)).toBeGreaterThan(0);
  expect((await assets(page)).some((asset) => asset.fileName === "cancelled.mp4")).toBe(false);
});

test("project opening reuses matching files without needing another media-sized staging area", async ({ page }) => {
  await openPosta(page); await uploadSlide(page, 1, fixtures.photo);
  const ref = (await assets(page))[0]!.resourceRef;
  const loaded = page.waitForEvent("load");
  await page.evaluate(async () => {
    const { createProjectFile, readProjectFile, restoreProject } = await import("/src/app/project-transfer.ts");
    const project = await readProjectFile((await createProjectFile()).blob);
    // Enough for workspace metadata, less than this photo's 36 KB.
    Object.defineProperty(navigator.storage, "estimate", { configurable: true, value: async () => ({ usage: 1_000_000, quota: 1_020_000 }) });
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "leases") throw new Error("Matching media was staged again");
      return put.apply(this, args);
    };
    void restoreProject(project).catch((error: unknown) => { sessionStorage.setItem("test:restore-error", String(error)); });
  });
  await loaded; await page.locator("[data-posta-canvas]").waitFor();
  expect(await page.evaluate(() => sessionStorage.getItem("test:restore-error"))).toBeNull();
  expect(await entryBytes(page, ref)).toBeGreaterThan(0);
  expect((await assets(page))[0]!.resourceRef).toBe(ref);
});

test("compressed project entries are expanded in a worker with an actual output limit", async ({ page }) => {
  await openPosta(page);
  const size = 2 * 1024 * 1024;
  const compressed = Array.from(deflateSync(new Uint8Array(size).fill(37)));
  const result = await page.evaluate(async ({ compressed, size }) => {
    const { inflateProjectEntry } = await import("/src/posta/inflate-project-worker.ts");
    const blob = new Blob([new Uint8Array(compressed)]);
    const output = await inflateProjectEntry(blob, size);
    let rejected = false;
    try { await inflateProjectEntry(blob, 256 * 1024 + 1); } catch { rejected = true; }
    return { bytes: output.size, rejected, first: new Uint8Array(await output.slice(0, 1).arrayBuffer())[0] };
  }, { compressed, size });
  expect(result).toEqual({ bytes: size, rejected: true, first: 37 });
});

test("private-storage fallback chunks large files, exports one resource and frees all chunks", async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, ...rest: [IDBValidKey?]) {
      if (this.name === "leases" && value && typeof value === "object" && "blob" in value) throw new DOMException("Blob unavailable", "DataCloneError");
      return rest.length ? put.call(this, value, rest[0]) : put.call(this, value);
    };
  });
  await openPosta(page);
  const clip = readFileSync(fixtures.clip), free = Buffer.alloc(8 * 1024 * 1024);
  free.writeUInt32BE(free.length); free.write("free", 4);
  const buffer = Buffer.concat([clip, free]);
  const digest = createHash("sha256").update(buffer).digest("hex");
  await page.locator("input[data-posta-media-input]").setInputFiles({ name: "chunked.mp4", mimeType: "video/mp4", buffer });
  await expect.poll(async () => (await assets(page)).find((asset) => asset.fileName === "chunked.mp4")?.resourceRef).toBe(`media:file:sha256:${digest}`);
  const result = await page.evaluate(async () => {
    const { createProjectFile } = await import("/src/app/project-transfer.ts");
    const { readProjectArchive } = await import("/src/posta/project-file.ts");
    const archive = await readProjectArchive((await createProjectFile()).blob);
    const db = await new Promise<IDBDatabase>((resolve) => { const request = indexedDB.open("toolcraft-binary-assets"); request.onsuccess = () => resolve(request.result); });
    const rows = await new Promise<{ bytes?: Uint8Array; chunkRefs?: string[]; dependencies: string[] }[]>((resolve) => { const request = db.transaction("entries").objectStore("entries").getAll(); request.onsuccess = () => resolve(request.result); });
    db.close();
    const bytes = new Uint8Array(await archive.resources[0]!.blob.arrayBuffer());
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (value) => value.toString(16).padStart(2, "0")).join("");
    const parent = rows.find((row) => row.chunkRefs);
    return { resources: archive.resources.length, digest, chunks: parent?.chunkRefs?.length,
      legacyCollectorSafe: parent?.chunkRefs?.every((ref) => parent.dependencies.includes(ref)),
      maxRowBytes: Math.max(...rows.map((row) => row.bytes?.length ?? 0)) };
  });
  expect(result.resources).toBe(1); expect(result.digest).toBe(digest);
  expect(result.legacyCollectorSafe).toBe(true);
  expect(result.chunks).toBeGreaterThan(1); expect(result.maxRowBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
  await page.getByRole("button", { name: "Close media library" }).click();
  await deleteFile(page, "chunked.mp4");
  const tray = await storagePanel(page);
  const clean = tray.getByRole("button", { name: "Free up deleted files", exact: true });
  await expect(clean).toBeEnabled(); await clean.click();
  await page.getByRole("dialog", { name: "Free up deleted files?", exact: true }).getByRole("button", { name: "Free up", exact: true }).click();
  await expect(tray.getByRole("status")).toContainText("Freed");
  const remaining = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => { const r = indexedDB.open("toolcraft-binary-assets"); r.onsuccess = () => resolve(r.result); });
    const count = await new Promise<number>((resolve) => { const r = db.transaction("entries").objectStore("entries").count(); r.onsuccess = () => resolve(r.result); });
    db.close(); return count;
  });
  expect(remaining).toBe(0);
});

test("a failed chunked write rolls back every staged byte without changing the workspace", async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    let chunks = 0;
    IDBObjectStore.prototype.put = function (value: unknown, ...rest: [IDBValidKey?]) {
      if (this.name === "leases" && value && typeof value === "object") {
        if ("blob" in value) throw new DOMException("Blob unavailable", "DataCloneError");
        if ("ref" in value && String(value.ref).startsWith("chunk:") && ++chunks === 2) throw new DOMException("Full", "QuotaExceededError");
      }
      return rest.length ? put.call(this, value, rest[0]) : put.call(this, value);
    };
  });
  await openPosta(page);
  const before = await readSavedWorkspace(page);
  const result = await page.evaluate(async () => {
    const { openProjectRepository } = await import("/src/app/project-transfer.ts");
    const repository = openProjectRepository(), lease = await repository.beginLease("partial-write");
    let failure = "";
    try { await lease.put("test:large", new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]), { contentType: "application/octet-stream", durable: true }); }
    catch (error) { failure = (error as Error).name; }
    await lease.rollback(); await repository.dispose();
    const db = await new Promise<IDBDatabase>((resolve) => { const r = indexedDB.open("toolcraft-binary-assets"); r.onsuccess = () => resolve(r.result); });
    const count = (name: string) => new Promise<number>((resolve) => { const r = db.transaction(name).objectStore(name).count(); r.onsuccess = () => resolve(r.result); });
    const result = { failure, staged: await count("leases"), committed: await count("entries") };
    db.close(); return result;
  });
  expect(result).toEqual({ failure: "QuotaExceededError", staged: 0, committed: 0 });
  expect(await readSavedWorkspace(page)).toBe(before);
});
