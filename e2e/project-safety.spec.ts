// Work is saved only in the browser (IndexedDB, src/posta/workspace-storage.ts):
// a notice when saving fails or can't work at all, a question before closing
// a tab with unsaved changes, and a crash screen instead of a blank page.
// (Project files and backups were removed in 0.4.4.0; docs/project-backup-log.md.)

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
} from "./posta-test-helpers";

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
  await expect(notice.getByRole("button")).toHaveCount(0);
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
  await expect(notice).toContainText("Allow site data");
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
  await expect(slidesPanel(page)).toContainText("Instagram carousel : 1080 × 1350 px");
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
  await expect(crash.getByRole("button", { name: /Download/u })).toHaveCount(0);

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
