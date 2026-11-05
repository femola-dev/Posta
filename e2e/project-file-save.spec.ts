// The OS picker itself isn't scriptable in Playwright. These tests hold its
// response and the writable stream's close separately, and also exercise a
// real Chromium file handle for persistence / overwrite across reloads.
import { expect, test, type Page } from "@playwright/test";
import { chooseFormat, openPosta, readSavedWorkspace } from "./posta-test-helpers";

type SaveHarness = {
  picks: number; writes: number; closes: number; aborts: number; permissions: number;
  failure: "write" | "close" | null;
  saved: Blob | null;
  choose(): void; cancel(): void; finish(): void;
};
type SaveWindow = Window & { saveHarness: SaveHarness };
const status = (page: Page) => page.locator("[data-posta-save-status]");
const history = (page: Page) => page.evaluate(() => localStorage.getItem("posta:last-copy:v1"));

async function installPicker(page: Page) {
  await page.addInitScript(() => {
    let acceptPicker: (handle: unknown) => void, rejectPicker: (error: unknown) => void, acceptClose: () => void;
    const harness: SaveHarness = {
      picks: 0, writes: 0, closes: 0, aborts: 0, permissions: 0, failure: null, saved: null,
      choose: () => acceptPicker(handle), cancel: () => rejectPicker(new DOMException("Cancelled", "AbortError")), finish: () => acceptClose(),
    };
    const handle = {
      name: "same-project.posta",
      requestPermission: async () => { harness.permissions++; return "granted"; },
      createWritable: async () => {
        let staged: Blob;
        return {
          write: async (blob: Blob) => { harness.writes++; if (harness.failure === "write") throw new Error("Disk full"); staged = blob; },
          close: async () => { harness.closes++; if (harness.failure === "close") throw new Error("Disk full"); await new Promise<void>((resolve) => { acceptClose = resolve; }); harness.saved = staged; },
          abort: async () => { harness.aborts++; },
        };
      },
    };
    (window as unknown as SaveWindow).saveHarness = harness;
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: () => {
      harness.picks++;
      return new Promise((resolve, reject) => { acceptPicker = resolve; rejectPicker = reject; });
    } });
  });
}
async function finishSave(page: Page, closeNumber: number) {
  await expect.poll(() => page.evaluate(() => (window as unknown as SaveWindow).saveHarness.closes)).toBe(closeNumber);
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.finish());
  await expect(status(page)).toContainText("Last saved");
}
async function savedManifest(page: Page) {
  return page.evaluate(async () => {
    const { readProjectArchive } = await import("/src/posta/project-file.ts");
    const project = await readProjectArchive((window as unknown as SaveWindow).saveHarness.saved!);
    return { savedAt: project.savedAt, workspace: project.workspace };
  });
}

test("cancelled Save dialog leaves the saved status and toast unchanged", async ({ page }) => {
  await installPicker(page); await openPosta(page); await chooseFormat(page, "Carousel");
  await expect(status(page)).toContainText("File not saved");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toHaveText("Saving…");
  expect(await history(page)).toBeNull();
  expect(await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.writes)).toBe(0);
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.cancel());
  await expect(status(page)).toContainText("File not saved");
  expect(await history(page)).toBeNull();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("live edits invalidate a confirmed file save even when browser storage fails", async ({ page }) => {
  await installPicker(page); await openPosta(page); await chooseFormat(page, "Carousel");
  await page.keyboard.press("ControlOrMeta+s");
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.choose());
  await finishSave(page, 1);
  const confirmedHistory = await history(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "workspace") throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await chooseFormat(page, "Story");
  await expect(status(page)).toContainText("Unsaved changes");
  await expect(page.locator('[data-toolcraft-persistence-notice="quota"]')).toBeVisible();
  expect(await history(page)).toBe(confirmedHistory);
  expect(JSON.stringify((await savedManifest(page)).workspace)).toContain('"format":"carousel"');
});

test("Save waits for file close; Cmd+S rewrites the same file and refreshes its timestamp", async ({ page }) => {
  await installPicker(page); await openPosta(page); await chooseFormat(page, "Carousel");
  await expect(status(page)).toHaveText(/^File not savedPress (⌘\+|Ctrl\+)S to save$/u);
  await expect(page.locator("[data-posta-document-name]")).toHaveText("Untitled");
  await page.keyboard.press("ControlOrMeta+s");
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.choose());
  await expect.poll(() => page.evaluate(() => (window as unknown as SaveWindow).saveHarness.closes)).toBe(1);
  await expect(status(page)).toHaveText("Saving…");
  expect(await history(page)).toBeNull();
  await expect(page.getByRole("status")).toHaveCount(0);
  await finishSave(page, 1);
  const first = await savedManifest(page);
  expect(JSON.stringify(first.workspace)).toContain('"format":"carousel"');
  const firstHistory = await history(page);
  await chooseFormat(page, "Story");
  await expect(status(page)).toContainText("Unsaved changes");
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as SaveWindow).saveHarness.closes)).toBe(2);
  await expect(status(page)).toHaveText("Saving…");
  expect(await history(page)).toBe(firstHistory);
  expect(await savedManifest(page)).toEqual(first);
  await finishSave(page, 2);
  const second = await savedManifest(page);
  expect(JSON.stringify(second.workspace)).toContain('"format":"story"');
  expect(second.savedAt).not.toBe(first.savedAt);
  expect(await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.picks)).toBe(1);
  expect(await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.permissions)).toBe(1);
  await expect(page.getByRole("status")).toHaveText("Saved to same-project.posta.");
  // The File menu chip names the file, and the save chip drops its shortcut: nothing left to save.
  await expect(page.locator("[data-posta-document-name]")).toHaveText("same-project.posta");
  await expect(status(page)).toHaveText(/^Last saved \d{1,2}:\d{2}(am|pm)$/u);
});

test("failed writes and cancelled Save as preserve the last confirmed save", async ({ page }) => {
  await installPicker(page); await openPosta(page); await chooseFormat(page, "Carousel");
  await page.keyboard.press("ControlOrMeta+s");
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.choose());
  await finishSave(page, 1);
  const first = await savedManifest(page), firstHistory = await history(page);
  await chooseFormat(page, "Story");
  await page.evaluate(() => { (window as unknown as SaveWindow).saveHarness.failure = "close"; });
  await page.keyboard.press("ControlOrMeta+s");
  const error = page.getByRole("dialog", { name: "Can't save project" });
  await expect(error).toContainText("Disk full");
  expect(await history(page)).toBe(firstHistory);
  expect(await savedManifest(page)).toEqual(first);
  await error.getByRole("button", { name: "OK", exact: true }).click();
  await page.getByRole("button", { name: /^File menu/u }).click();
  await page.getByRole("menuitem", { name: "Save as…", exact: true }).click();
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.cancel());
  await expect(status(page)).toContainText("Unsaved changes");
  expect(await history(page)).toBe(firstHistory);
  await page.evaluate(() => { (window as unknown as SaveWindow).saveHarness.failure = null; });
  await page.keyboard.press("ControlOrMeta+s");
  await finishSave(page, 3);
  expect(await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.picks)).toBe(2);
});

test("a download is never recorded as a confirmed file save", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
  await openPosta(page); await chooseFormat(page, "Carousel");
  const downloading = page.waitForEvent("download");
  await page.keyboard.press("ControlOrMeta+s"); await downloading;
  await expect(status(page)).toContainText("Downloaded");
  await expect(status(page)).not.toContainText("saved");
  await expect(page.getByRole("status")).toHaveText("Download started. Posta can't confirm whether you saved the file.");
  expect(await history(page)).toBeNull();
});

test("a confirmed file write updates this tab even when copy-history storage fails", async ({ page }) => {
  await installPicker(page); await openPosta(page); await chooseFormat(page, "Carousel");
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "posta:last-copy:v1") throw new DOMException("Storage full", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  await page.keyboard.press("ControlOrMeta+s");
  await page.evaluate(() => (window as unknown as SaveWindow).saveHarness.choose());
  await finishSave(page, 1);
  expect(await history(page)).toBeNull();
  await chooseFormat(page, "Story");
  await expect(status(page)).toContainText("Unsaved changes");
});

test("a real file handle persists across reload and rewrites one project file", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WebKit has no chosen-file picker; its download fallback is covered separately.");
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: async () => {
    localStorage.setItem("test:save-pickers", String(Number(localStorage.getItem("test:save-pickers") ?? 0) + 1));
    return (await navigator.storage.getDirectory()).getFileHandle("single-project.posta", { create: true });
  } }));
  await openPosta(page); await chooseFormat(page, "Carousel");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toContainText("Last saved");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  await openPosta(page); await chooseFormat(page, "Story");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toContainText("Last saved");
  expect(await page.evaluate(() => localStorage.getItem("test:save-pickers"))).toBe("1");
  const actual = await page.evaluate(async () => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle("single-project.posta")).getFile();
    const { readProjectArchive } = await import("/src/posta/project-file.ts");
    return (await readProjectArchive(file)).workspace;
  });
  expect(JSON.stringify(actual)).toContain('"format":"story"');
  // Opening file bytes must not keep permission to overwrite the previous
  // project's destination. Its next Save asks for a destination again.
  const bytes = await page.evaluate(async () => [...new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle("single-project.posta")).getFile()).arrayBuffer())]);
  await chooseFormat(page, "Carousel");
  await page.locator("[data-posta-project-input]").setInputFiles({ name: "opened-project.posta", mimeType: "application/zip", buffer: Buffer.from(bytes) });
  const loaded = page.waitForEvent("load");
  await page.getByRole("dialog", { name: /^Open /u }).getByRole("button", { name: "Open project", exact: true }).click(); await loaded;
  await expect(status(page)).toContainText("Last saved");
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("test:save-pickers"))).toBe("2");
  await expect(status(page)).toContainText("Last saved");
});
