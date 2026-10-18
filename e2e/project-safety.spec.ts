// Work is saved only in the browser, so it must be hard to lose: Download
// project / Open project, the notice when saving fails, and the crash screen.

import { readFileSync } from "node:fs";

import { strFromU8, unzipSync } from "fflate";
import { expect, test, type Download, type Page } from "@playwright/test";

import {
  chooseFormat,
  fixtures,
  openBrand,
  openMediaLibrary,
  openPosta,
  selectionPanel,
  selectSlide,
  setGuides,
  setSlideCount,
  slidesPanel,
  textBoxes,
  uploadFont,
  uploadLogo,
  uploadSlide,
} from "./posta-test-helpers";

const workspaceKey = "toolcraft:posta:state:v2";

type ProjectManifest = {
  missingRefs: string[];
  resources: { contentType: string; path: string; ref: string }[];
  settings: Record<string, string>;
  workspace: { state: { mediaAssets: { fileName: string }[]; values: Record<string, unknown> }; version: number };
};

function readProject(download: Download, path: string): { files: Record<string, Uint8Array>; manifest: ProjectManifest } {
  expect(download.suggestedFilename()).toMatch(/^posta-project-\d{4}-\d{2}-\d{2}\.posta$/u);
  const files = unzipSync(readFileSync(path));
  return { files, manifest: JSON.parse(strFromU8(files["project.json"]!)) as ProjectManifest };
}

async function openPostaMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Posta version" }).click();
}

async function downloadProjectFromMenu(page: Page): Promise<Download> {
  await openPostaMenu(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^Download project/u }).click();
  return downloading;
}

async function slideCenterColor(page: Page, number: number): Promise<number[]> {
  return page.evaluate((n) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`[data-posta-slide="${n}"] canvas`);
    if (!canvas || canvas.width === 0) return [];
    const probe = new OffscreenCanvas(1, 1);
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, number);
}

test("Download project, clearing the browser's storage and Open project brings back slides, media, logos and fonts", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await chooseFormat(page, "Carousel");
  await setSlideCount(page, 2);
  await uploadSlide(page, 1, fixtures.photo);
  // Slide 2: its own red background and a text box in an uploaded font.
  await selectSlide(page, 2);
  const background = selectionPanel(page).getByRole("textbox", { exact: true, name: "Slide 2 background hex" });
  await background.fill("#FF0000");
  await background.press("Enter");
  await expect.poll(() => slideCenterColor(page, 2)).toEqual([255, 0, 0]);
  await uploadFont(page, fixtures.fontVariable);
  await expect(textBoxes(page)).toHaveCount(1);
  await uploadLogo(page, fixtures.logo);
  const brand = await openBrand(page);
  await expect(brand.getByRole("button", { name: /^Add posta-logo\.svg/u })).toBeVisible();
  await expect(brand.getByRole("list", { name: "Uploaded fonts" })).toContainText("inter-latin-wght-normal.woff2");
  await page.keyboard.press("Escape");
  const photoColor = await slideCenterColor(page, 1);
  expect(photoColor).not.toEqual([0, 0, 0]);

  const download = await downloadProjectFromMenu(page);
  const path = (await download.path())!;
  const { files, manifest } = readProject(download, path);
  expect(manifest.missingRefs).toEqual([]);
  // The photo, the logo and the font file, each with its bytes.
  expect(manifest.resources.map((resource) => resource.contentType).sort()).toEqual(
    expect.arrayContaining([expect.stringMatching(/^image\/png/u), expect.stringMatching(/^image\/svg/u)]),
  );
  expect(manifest.resources.length).toBeGreaterThanOrEqual(3);
  for (const resource of manifest.resources) expect(files[resource.path]!.byteLength).toBeGreaterThan(0);
  expect(manifest.workspace.state.mediaAssets.map((asset) => asset.fileName).sort()).toEqual(
    ["inter-latin-wght-normal.woff2", "posta-logo.svg", "posta-photo.png"],
  );

  // Lose everything this browser saved for Posta.
  await page.evaluate(async () => {
    localStorage.clear();
    // Deletion finishes once this page's connections close (below).
    for (const database of await indexedDB.databases()) if (database.name) indexedDB.deleteDatabase(database.name);
  });
  await page.goto("about:blank");
  await openPosta(page);
  await expect(page.locator("[data-posta-slide]")).toHaveCount(1);
  await expect(textBoxes(page)).toHaveCount(0);

  // Open project: the file chooser, a confirmation, then a reload.
  await openPostaMenu(page);
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /^Open project/u }).click();
  await (await choosing).setFiles({ buffer: readFileSync(path), mimeType: "application/zip", name: download.suggestedFilename() });
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("replaces the slides, media, logos and fonts");
  const reloaded = page.waitForEvent("load");
  await confirm.getByRole("button", { exact: true, name: "Open project" }).click();
  await reloaded;
  await openPosta(page);

  await expect(page.locator("[data-posta-slide]")).toHaveCount(2);
  await expect(slidesPanel(page)).toContainText("1080 × 1350");
  await expect(textBoxes(page)).toHaveCount(1);
  await expect.poll(() => slideCenterColor(page, 2)).toEqual([255, 0, 0]);
  await expect.poll(() => slideCenterColor(page, 1), { timeout: 15_000 }).toEqual(photoColor);
  await openMediaLibrary(page);
  await expect(page.getByRole("dialog", { name: "Uploaded media" })).toContainText("posta-photo.png");
  await page.getByRole("button", { name: "Close media library" }).click();
  const restoredBrand = await openBrand(page);
  await expect(restoredBrand.getByRole("button", { name: /^Add posta-logo\.svg/u })).toBeVisible();
  await expect(restoredBrand.getByRole("list", { name: "Uploaded fonts" })).toContainText("inter-latin-wght-normal.woff2");
  await expect(restoredBrand.getByText("Failed to load")).toHaveCount(0);
  // The restored files stay: they are saved again after the reload.
  await page.reload();
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).toContain("posta-photo.png");
});

test("Open project explains a file that isn't a project and keeps the current work", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await openPostaMenu(page);
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: /^Open project/u }).click();
  await (await choosing).setFiles({ buffer: Buffer.from("not a zip"), mimeType: "application/zip", name: "notes.posta" });
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("isn't a Posta project");
  await dialog.getByRole("button", { exact: true, name: "OK" }).click();
  await expect(slidesPanel(page)).toContainText("1080 × 1350");
});

test("when saving fails because storage is full, a notice says so and offers a download of the unsaved work", async ({ page }) => {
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

  // The download has the edits that couldn't be saved.
  const downloading = page.waitForEvent("download");
  await notice.getByRole("button", { exact: true, name: "Download project" }).click();
  const download = await downloading;
  const { manifest } = readProject(download, (await download.path())!);
  expect(JSON.stringify(manifest.workspace)).toContain('"format":"carousel"');
  expect(await page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).not.toContain('"format":"carousel"');

  // Once there is space again, the next save goes through and the notice goes away.
  await page.evaluate(() => (window as unknown as { __restoreSetItem: () => void }).__restoreSetItem());
  await setSlideCount(page, 3);
  await expect(notice).toHaveCount(0);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).toContain('"format":"carousel"');
});

test("a crash shows a backup download, reload and a confirmed reset instead of a blank page", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) ?? "", workspaceKey)).toContain('"format":"carousel"');
  // Make the editor throw while rendering (the version menu is always shown).
  await page.route(/\/src\/app\/VersionMenu\.tsx/u, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/function VersionMenu\(\) \{/u, 'function VersionMenu() {\n  throw new Error("Test crash");');
    await route.fulfill({ body, response });
  });
  await page.reload();
  const crash = page.locator("[data-posta-crash]");
  await expect(crash).toContainText("Posta ran into a problem");
  await expect(crash).toContainText("Test crash");

  const downloading = page.waitForEvent("download");
  await crash.getByRole("button", { exact: true, name: "Download backup" }).click();
  const download = await downloading;
  const { manifest } = readProject(download, (await download.path())!);
  expect(JSON.stringify(manifest.workspace)).toContain('"format":"carousel"');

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
