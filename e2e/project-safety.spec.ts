// Work is saved only in the browser: a notice when saving fails, and a crash
// screen instead of a blank page. (Project files and backups were removed in
// 0.4.4.0; docs/project-backup-log.md.)

import { expect, test } from "@playwright/test";

import { chooseFormat, openPosta, setSlideCount } from "./posta-test-helpers";

const workspaceKey = "toolcraft:posta:state:v2";

test("when saving fails because storage is full, a notice says so until a save goes through", async ({ page }) => {
  await openPosta(page);
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  // Fill the disk: every save of the workspace now fails.
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    (window as unknown as { __restoreSetItem: () => void }).__restoreSetItem = () => { Storage.prototype.setItem = setItem; };
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      setItem.call(this, name, value);
    };
  }, workspaceKey);
  await chooseFormat(page, "Carousel");
  const notice = page.locator("[data-toolcraft-persistence-notice=quota]");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("storage is full");
  // Further edits retry the save; the notice stays up meanwhile.
  await setSlideCount(page, 2);
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("button")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).not.toContain('"format":"carousel"');

  // Once there is space again, the next save goes through and the notice goes away.
  await page.evaluate(() => (window as unknown as { __restoreSetItem: () => void }).__restoreSetItem());
  await setSlideCount(page, 3);
  await expect(notice).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).toContain('"format":"carousel"');
});

test("a crash shows reload and a confirmed reset instead of a blank page", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).toContain('"format":"carousel"');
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
  expect(await page.evaluate((key) => localStorage.getItem(key), workspaceKey)).not.toBeNull();
  await crash.getByRole("button", { name: "Reset workspace…" }).click();
  await expect(crash.getByRole("alertdialog")).toContainText("can't be undone");
  const reloaded = page.waitForEvent("load");
  await crash.getByRole("button", { exact: true, name: "Delete and reset" }).click();
  await reloaded;
  // The saved Carousel is gone: nothing is saved, or (when the editor starts
  // again; WebKit keeps the broken test module cached) a fresh workspace.
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).not.toContain('"format":"carousel"');
});
