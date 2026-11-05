// Work is saved only in the browser (IndexedDB, src/posta/workspace-storage.ts):
// a notice when saving fails or can't work at all, a question before closing
// a tab with unsaved changes, and a crash screen instead of a blank page.
// Project copies preserve the live work even when browser saving fails.

import { readFileSync } from "node:fs";
import { strFromU8, unzipSync, zipSync, strToU8 } from "fflate";

import { expect, test, type Page } from "@playwright/test";

import {
  allowLeavingPage,
  chooseFormat,
  installPostaProbes,
  openPosta,
  postaCanvas,
  readSavedWorkspace,
  setSlideCount,
  slidesPanel,
  workspaceKey,
  writeSavedWorkspace,
  reloadPosta,
  fixtures, uploadSlide, uploadFont, uploadLogo, openBrand, addText, typeIntoEditingBox, textBoxes, revealSlide,
} from "./posta-test-helpers";

// Exercise the download fallback here. Confirmed file writes have their own
// picker / writable-stream integration coverage in project-file-save.spec.ts.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
});

/** Every write of the workspace fails as if the disk were full, until `restore`. */
async function fillStorage(page: Page): Promise<{ restore: () => Promise<void> }> {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    (window as unknown as { __restorePut: () => void }).__restorePut = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "workspace") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  return { restore: () => page.evaluate(() => (window as unknown as { __restorePut: () => void }).__restorePut()) };
}

test("when saving fails because storage is full, a notice says so until a save goes through", async ({ page }) => {
  await openPosta(page);
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  const storage = await fillStorage(page);
  await chooseFormat(page, "Carousel");
  const notice = page.locator("[data-toolcraft-persistence-notice=quota]");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("storage is full");
  // Further edits retry the save; the notice stays up meanwhile.
  await setSlideCount(page, 2);
  await expect(notice).toBeVisible();
  const downloading = page.waitForEvent("download");
  await notice.getByRole("button", { name: "Download a copy", exact: true }).click();
  const copy = await downloading;
  const manifest = readManifest((await copy.path())!);
  expect(JSON.stringify(manifest.workspace)).toContain('"format":"carousel"');
  await shot(page, "save-failed-notice");
  expect(await readSavedWorkspace(page)).not.toContain('"format":"carousel"');

  // Once there is space again, the next save goes through and the notice goes away.
  await storage.restore();
  await setSlideCount(page, 3);
  await expect(notice).toHaveCount(0);
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
});

test("closing or reloading with an edit that isn't saved asks first; with everything saved it doesn't", async ({ page }) => {
  await openPosta(page);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => dialogs.push(dialog.type()));
  await fillStorage(page);
  await chooseFormat(page, "Carousel");
  await expect(page.locator("[data-toolcraft-persistence-notice=quota]")).toBeVisible();
  // allowLeavingPage (openPosta) answers "Leave"; the Carousel wasn't saved.
  await reloadPosta(page);
  expect(dialogs).toEqual(["beforeunload"]);
  await page.locator(postaCanvas).waitFor({ state: "attached" });
  await expect(slidesPanel(page)).toContainText("Instagram reel");

  // The reload dropped the failing storage: this edit saves.
  await chooseFormat(page, "Story");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"story"');
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  await reloadPosta(page);
  await page.locator(postaCanvas).waitFor({ state: "attached" });
  expect(dialogs).toEqual(["beforeunload"]);
});

test("when the browser blocks storage, Posta says so as soon as it opens", async ({ page }) => {
  allowLeavingPage(page);
  await installPostaProbes(page);
  await page.addInitScript(() => {
    IDBFactory.prototype.open = function () {
      throw new DOMException("Site data is blocked.", "SecurityError");
    };
  });
  await page.goto("/app/");
  await page.locator(postaCanvas).waitFor({ state: "attached" });
  const notice = page.locator("[data-toolcraft-persistence-notice=unavailable]");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Can't save in this browser");
  await expect(notice).toContainText("allow site data");
});

test("work saved in localStorage by an older version moves into IndexedDB", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  // As 0.4.4.0 and earlier saved it: only in localStorage.
  const workspace = await readSavedWorkspace(page);
  await page.evaluate(({ key, workspace }) => localStorage.setItem(key, workspace), { key: workspaceKey, workspace });
  await writeSavedWorkspace(page, null);
  await reloadPosta(page);
  await expect(slidesPanel(page)).toContainText("Instagram carousel: 1080 × 1350 px");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  // The old copy is gone, freeing localStorage's small quota.
  expect(await page.evaluate((key) => localStorage.getItem(key), workspaceKey)).toBeNull();
});

test("a crash shows reload and a confirmed reset instead of a blank page", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  // Make the editor throw while rendering (the version pill is always shown).
  await page.route(/\/src\/app\/VersionMenu\.tsx/u, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/function VersionMenu\(\) \{/u, 'function VersionMenu() {\n  throw new Error("Test crash");');
    await route.fulfill({ body, response });
  });
  await page.reload();
  const crash = page.locator("[data-posta-crash]");
  await expect(crash).toContainText("Posta ran into a problem");
  await expect(crash).toContainText("Test crash");
  await expect(crash.getByRole("button", { exact: true, name: "Reload" })).toBeVisible();
  const downloading = page.waitForEvent("download");
  await crash.getByRole("button", { name: "Download a copy", exact: true }).click();
  const download = await downloading;
  expect(JSON.stringify(readManifest((await download.path())!).workspace)).toContain('"format":"carousel"');
  await shot(page, "crash-screen");

  // Reset asks first; Cancel keeps the work.
  await crash.getByRole("button", { name: "Reset workspace…" }).click();
  await crash.getByRole("button", { exact: true, name: "Cancel" }).click();
  expect(await readSavedWorkspace(page)).toContain('"format":"carousel"');
  await crash.getByRole("button", { name: "Reset workspace…" }).click();
  await expect(crash.getByRole("alertdialog")).toContainText("can't be undone");
  const reloaded = page.waitForEvent("load");
  await crash.getByRole("button", { exact: true, name: "Delete and reset" }).click();
  await reloaded;
  // The saved Carousel is gone: nothing is saved, or (when the editor starts
  // again; WebKit keeps the broken test module cached) a fresh workspace.
  await expect.poll(() => readSavedWorkspace(page)).not.toContain('"format":"carousel"');
});


type Manifest = { workspace: { version: number; state: { mediaAssets: { fileName: string }[]; values: Record<string, unknown> } }; settings: Record<string, string>; resources: { ref: string; path: string; contentType: string }[]; missingRefs: string[] };
function readManifest(path: string): Manifest {
  return JSON.parse(strFromU8(unzipSync(readFileSync(path))["project.json"]!)) as Manifest;
}
async function shot(page: Page, name: string): Promise<void> {
  await page.locator('[data-slot="dropdown-menu-content"], [data-slot="dialog-content"]').evaluateAll(async (elements) => {
    await Promise.all(elements.flatMap((element) => element.getAnimations({ subtree: true })).map((animation) => animation.finished.catch(() => undefined)));
  });
  await page.screenshot({ path: `/tmp/posta-storage-review/${test.info().project.name}/${name}.png` });
}
async function saveCopy(page: Page) {
  const downloading = page.waitForEvent("download");
  await page.keyboard.press("ControlOrMeta+s");
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^posta-project\.posta$/u);
  return download;
}
async function chooseCopy(page: Page, path: string): Promise<void> {
  const choosing = page.waitForEvent("filechooser");
  await page.keyboard.press("ControlOrMeta+o");
  await (await choosing).setFiles(path);
}

test("a whole project survives clearing all browser storage and remains editable", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setSlideCount(page, 2);
  await uploadSlide(page, 1, fixtures.photo);
  await uploadSlide(page, 2, fixtures.clip);
  await addText(page);
  await typeIntoEditingBox(page, "A portable project");
  await uploadFont(page, fixtures.fontVariable);
  await uploadLogo(page, fixtures.logo);
  const brand = await openBrand(page);
  await expect(brand).toContainText("inter-latin-wght-normal.woff2");
  await expect(brand.getByRole("button", { name: /^Add posta-logo/u })).toBeVisible();
  await brand.getByRole("button", { name: /^Add posta-logo/u }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-posta-save-status]")).toHaveAttribute("data-warning", "true");
  await shot(page, "browser-only-warning");
  const download = await saveCopy(page), path = (await download.path())!;
  const manifest = readManifest(path);
  expect(manifest.missingRefs).toEqual([]);
  expect(manifest.workspace.state.mediaAssets.map((asset) => asset.fileName).sort()).toEqual(["inter-latin-wght-normal.woff2", "posta-clip-h264.mp4", "posta-logo.svg", "posta-photo.png"].sort());
  expect(manifest.settings["posta:last-copy:v1"]).toBeUndefined();
  await page.evaluate(async () => {
    localStorage.clear(); sessionStorage.clear();
    for (const database of await indexedDB.databases()) if (database.name) indexedDB.deleteDatabase(database.name);
  });
  await page.goto("about:blank");
  await openPosta(page);
  await expect(page.locator("[data-posta-slide]")).toHaveCount(1);
  const reload = page.waitForEvent("load");
  await chooseCopy(page, path);
  await reload;
  await expect(page.locator("[data-posta-slide]")).toHaveCount(2);
  await expect(page.locator("[data-posta-save-status]")).toContainText("Last saved");
  await expect(textBoxes(page)).toHaveAttribute("aria-label", "Text: A portable project");
  await expect.poll(() => readSavedWorkspace(page)).toContain("posta-photo.png");
  await textBoxes(page).first().dblclick();
  await typeIntoEditingBox(page, "Still editable");
  await expect(textBoxes(page)).toHaveAttribute("aria-label", "Text: Still editable");
  // A restored photo can still be moved on the canvas.
  await revealSlide(page, 1);
  const frame = page.locator('[data-posta-slide="1"] [data-posta-media-frame]').first();
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 20, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await frame.boundingBox())?.x).not.toBe(box.x);
});

test("download fallback says Downloaded, never saved; menu and Storage are discoverable", async ({ page }) => {
  await openPosta(page);
  const status = page.locator("[data-posta-save-status]");
  await expect(status).toHaveCount(0);
  await chooseFormat(page, "Carousel");
  await expect(status).toContainText("File not saved");
  // The chip says what a click does, and the menu says it holds the file actions.
  await expect(status).toContainText(/Press (⌘\+|Ctrl\+)S to download$/u);
  await expect(page.getByRole("button", { name: /^File menu: Untitled/u })).toBeVisible();
  await shot(page, "browser-only");
  await saveCopy(page);
  // A download is never a confirmed save: it says Downloaded, keeps ⌘S, and names the file.
  await expect(status).toContainText(/^Downloaded \d{1,2}:\d{2}(am|pm)Press (⌘\+|Ctrl\+)S to download$/u);
  await expect(page.getByRole("status")).toContainText("can't confirm");
  expect(await page.evaluate(() => localStorage.getItem("posta:last-copy:v1"))).toBeNull();
  await expect(page.locator("[data-posta-document-name]")).toHaveText("posta-project.posta");
  await shot(page, "download-unconfirmed");
  // View changes leave it as it is; an edit means unsaved changes.
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await page.mouse.move(250, 250); await page.mouse.wheel(100, 50);
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  await expect(status).toContainText("Downloaded");
  await setSlideCount(page, 2);
  await expect(status).toContainText("Unsaved changes");
  await shot(page, "download-still-browser-only");
  await page.getByRole("button", { name: /^File menu/u }).click();
  await expect(page.getByRole("menuitem", { name: "Storage…", exact: true })).toBeVisible();
  await shot(page, "menu");
  await page.getByRole("menuitem", { name: "Storage…", exact: true }).click();
  const storage = page.getByRole("dialog", { name: "Storage", exact: true });
  await expect(storage.getByRole("meter", { name: /^Project size:/u })).toBeVisible();
  await expect(storage.getByRole("listitem").filter({ hasText: "This project" })).toBeVisible();
  await shot(page, "storage");
  // Back returns to the File menu it came from.
  await storage.getByRole("button", { name: "Back to File menu" }).click();
  await expect(storage).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Storage…", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Storage…", exact: true }).click();
  await storage.getByRole("button", { name: "Uploaded media" }).click();
  await expect(page.getByRole("dialog", { name: "Uploaded media" })).toBeVisible();
});

test("invalid and damaged projects keep current work", async ({ page }) => {
  await openPosta(page); await chooseFormat(page, "Carousel");
  for (const buffer of [Buffer.from("not a zip"), Buffer.from(zipSync({ "project.json": strToU8('{"format":"posta-project","formatVersion":2}') }))]) {
    await page.locator("[data-posta-project-input]").setInputFiles({ name: "bad.posta", mimeType: "application/zip", buffer });
    const dialog = page.getByRole("dialog", { name: "Can't open project" });
    await expect(dialog).toBeVisible(); await shot(page, "error-dialog");
    await dialog.getByRole("button", { name: "OK", exact: true }).click();
    await expect(slidesPanel(page)).toContainText("Instagram carousel");
  }
});

test("open confirmation saves current work first, Cancel keeps it, and a project drop uses the same flow", async ({ page }) => {
  await openPosta(page); await chooseFormat(page, "Carousel");
  const copy = await saveCopy(page), path = (await copy.path())!;
  await chooseFormat(page, "Story");
  await chooseCopy(page, path);
  const dialog = page.getByRole("dialog", { name: /^Open /u });
  await expect(dialog).toContainText("It replaces the slides"); await shot(page, "open-confirm");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(slidesPanel(page)).toContainText("Instagram story");
  const payload = [...readFileSync(path)];
  await page.evaluate((bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], "dropped.posta", { type: "application/zip" }));
    document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
  }, payload);
  await expect(dialog).toContainText('Open "dropped.posta"?');
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save current work first", exact: true }).click();
  expect(JSON.stringify(readManifest((await (await downloading).path())!).workspace)).toContain('"format":"story"');
  await expect(dialog).toBeVisible();
  const loaded = page.waitForEvent("load");
  await dialog.getByRole("button", { name: "Open project", exact: true }).click(); await loaded;
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
});

test("a file dropped beside the slides stays in Posta and says where files go", async ({ page }) => {
  await openPosta(page);
  const prevented = await page.evaluate(async () => {
    const response = await fetch("/e2e/fixtures/posta-photo.png");
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([await response.blob()], "photo.png", { type: "image/png" }));
    dataTransfer.items.add(new File(["notes"], "notes.txt", { type: "text/plain" }));
    // The canvas background, not a slide: the browser would otherwise open the file.
    const target = document.querySelector('[aria-label="Canvas viewport"]')!;
    const over = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer });
    target.dispatchEvent(over);
    const drop = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer });
    target.dispatchEvent(drop);
    return { drop: drop.defaultPrevented, over: over.defaultPrevented };
  });
  expect(prevented).toEqual({ drop: true, over: true });
  await expect(page.getByRole("status").filter({ hasText: "Drop photos or videos onto a slide" })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/$/u);
});

test("old v1 projects open through the current migrations", async ({ page }) => {
  await openPosta(page);
  const loaded = page.waitForEvent("load");
  await chooseCopy(page, "src/posta/__fixtures__/project-v1.posta"); await loaded;
  await expect.poll(() => readSavedWorkspace(page)).toContain('"postaDataVersion":2');
  await expect.poll(() => readSavedWorkspace(page)).toContain("posta-photo.png");
  await expect(page.locator("[data-posta-save-status]")).toContainText("Last saved");
});

test("space is checked before a batch is stored and the status warns at eighty percent", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "storage", { configurable: true, value: {
      estimate: async () => ({ usage: 990000, quota: 1000000 }),
      persist: async () => false, persisted: async () => false,
    } });
  });
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect(page.locator("[data-posta-save-status]")).toContainText("Storage almost full");
  await shot(page, "storage-almost-full");
  const before = await readSavedWorkspace(page);
  await page.locator("input[data-posta-media-input]").setInputFiles(fixtures.clip);
  await expect(page.getByRole("dialog", { name: "Uploaded media" })).toContainText("doesn't fit");
  expect(JSON.parse(await readSavedWorkspace(page)).state.mediaAssets).toEqual(JSON.parse(before).state.mediaAssets);
});

test("opening a project pauses another tab without flashing a notice in the opening tab", async ({ page, context }) => {
  await openPosta(page); await chooseFormat(page, "Carousel");
  const download = await saveCopy(page);
  await chooseFormat(page, "Story");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"story"');
  const other = await context.newPage(); await openPosta(other);
  // The second tab is current; opening the file in the first tab must pause it even while idle.
  await chooseCopy(page, (await download.path())!);
  const loaded = page.waitForEvent("load");
  await expect(other.locator('[data-toolcraft-persistence-notice="stale-snapshot"]')).toHaveCount(0);
  await page.evaluate(async () => {
    const { isOpeningProject } = await import("/src/app/project-transfer.ts");
    const observer = new MutationObserver(() => {
      if (isOpeningProject() && document.querySelector('[data-toolcraft-persistence-notice="stale-snapshot"]')) sessionStorage.setItem("test:notice-flashed", "1");
    }); observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("dialog", { name: /^Open /u }).getByRole("button", { name: "Open project", exact: true }).click(); await loaded;
  expect(await page.evaluate(() => sessionStorage.getItem("test:notice-flashed"))).toBeNull();
  await expect(other.locator('[data-toolcraft-persistence-notice="stale-snapshot"]')).toBeVisible();
  // The paused tab can still keep its own changes before it reloads.
  await expect(other.locator('[data-toolcraft-persistence-notice="stale-snapshot"]').getByRole("button", { name: /^(Save project|Download a copy)$/u })).toBeVisible();
});

test("opening a second tab doesn't pause saving in the first", async ({ page, context }) => {
  await openPosta(page); await chooseFormat(page, "Carousel");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  // The new tab collapses its panel sections on open and saves that layout.
  const other = await context.newPage(); await openPosta(other);
  await other.waitForTimeout(500);
  await chooseFormat(page, "Story");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"story"');
  await expect(page.locator('[data-toolcraft-persistence-notice="stale-snapshot"]')).toHaveCount(0);
  expect(await readSavedWorkspace(page)).toContain('"format":"story"');
});


test("Save works during text editing and includes the current text buffer", async ({ page }) => {
  await openPosta(page); await addText(page);
  await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("Text still being edited");
  const copy = await saveCopy(page);
  expect(JSON.stringify(readManifest((await copy.path())!).workspace)).toContain("Text still being edited");
});

test("a failed restore preserves the current workspace and resumes browser saving", async ({ page }) => {
  await openPosta(page); await chooseFormat(page, "Carousel");
  const copy = await saveCopy(page);
  await chooseFormat(page, "Story");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"story"');
  const storage = await fillStorage(page);
  await chooseCopy(page, (await copy.path())!);
  await page.getByRole("dialog", { name: /^Open /u }).getByRole("button", { name: "Open project", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Can't open project" })).toContainText("your current work was kept");
  expect(await readSavedWorkspace(page)).toContain('"format":"story"');
  await storage.restore();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await chooseFormat(page, "Carousel");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
});

test("500 MB project cap rejects an oversized project and an aggregate upload batch before reading or storing them", async ({ page }) => {
  await page.addInitScript(() => {
    const size = Object.getOwnPropertyDescriptor(Blob.prototype, "size")!.get!;
    Object.defineProperty(File.prototype, "size", { configurable: true, get() {
      if (this.name.startsWith("oversized")) return 500_000_001;
      if (this.name === "half-a.mp4" || this.name === "half-b.mp4") return 250_000_000;
      return size.call(this);
    } });
  });
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(() => readSavedWorkspace(page)).toContain('"format":"carousel"');
  await page.locator("[data-posta-project-input]").setInputFiles({ name: "oversized.posta", mimeType: "application/zip", buffer: Buffer.from("never parsed") });
  const error = page.getByRole("dialog", { name: "Can't open project" });
  await expect(error).toContainText("500 MB limit");
  await error.getByRole("button", { name: "OK", exact: true }).click();
  expect(await readSavedWorkspace(page)).toContain('"format":"carousel"');
  await page.locator("input[data-posta-media-input]").setInputFiles([
    { name: "half-a.mp4", mimeType: "video/mp4", buffer: Buffer.from("never decoded") },
    { name: "half-b.mp4", mimeType: "video/mp4", buffer: Buffer.from("never decoded") },
  ]);
  await expect(page.getByRole("dialog", { name: "Uploaded media" })).toContainText("These files would take this project over the 500 MB limit");
  expect(JSON.parse(await readSavedWorkspace(page)).state.mediaAssets).toHaveLength(0);
  await page.getByRole("button", { name: "Close media library" }).click();
  for (const [selector, name, mimeType] of [
    ["[data-posta-logo-input]", "oversized-logo.svg", "image/svg+xml"],
    ["[data-posta-font-input]", "oversized-font.woff2", "font/woff2"],
  ]) {
    await page.locator(selector!).setInputFiles({ name: name!, mimeType: mimeType!, buffer: Buffer.from("never decoded") });
    const uploadError = page.getByRole("dialog", { name: "Can't upload files" });
    await expect(uploadError).toContainText("500 MB limit");
    await uploadError.getByRole("button", { name: "OK", exact: true }).click();
  }
});

test("a slow IndexedDB shows 'Still opening your work…', then says it couldn't open, not that site data is blocked", async ({ page }) => {
  allowLeavingPage(page);
  await page.addInitScript(() => {
    // Safari sometimes never answers the first open of the workspace database.
    // (Patched on the prototype: WebKit doesn't see an override on the instance.)
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number) {
      return name === "posta-workspace" ? ({}) as IDBOpenDBRequest : open.call(this, name, version);
    };
  });
  await page.clock.install();
  await page.goto("/app/");
  // The editor's modules load first (real time), then its timers start.
  const note = page.getByRole("status").filter({ hasText: "Still opening your work…" });
  await expect.poll(async () => { await page.clock.runFor(1_000); return note.count(); }, { timeout: 30_000 }).toBe(1);
  await expect(page.locator(postaCanvas)).toHaveCount(0);
  await expect.poll(async () => { await page.clock.runFor(2_000); return page.locator(postaCanvas).count(); }, { timeout: 30_000 }).toBe(1);
  await expect(page.getByText("Still opening your work…")).toHaveCount(0);
  const notice = page.locator('[data-toolcraft-persistence-notice="unavailable"]');
  await expect.poll(async () => { await page.clock.runFor(500); return notice.count(); }, { timeout: 15_000 }).toBe(1);
  await expect(notice).toContainText("couldn't open its saved work");
  await expect(notice).not.toContainText("blocked");
});

test("a downloaded project isn't typed as a zip, so Safari keeps the .posta file", async ({ page }) => {
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    const types: string[] = ((window as unknown as { blobTypes: string[] }).blobTypes = []);
    URL.createObjectURL = (object: Blob | MediaSource) => { if (object instanceof Blob) types.push(object.type); return create(object); };
  });
  await openPosta(page); await chooseFormat(page, "Carousel");
  await saveCopy(page);
  const types = await page.evaluate(() => (window as unknown as { blobTypes: string[] }).blobTypes);
  expect(types).toContain("application/octet-stream");
  expect(types).not.toContain("application/zip");
});
