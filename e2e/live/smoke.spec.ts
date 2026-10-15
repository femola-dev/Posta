import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { latestPostaVersion } from "../../src/posta/versions";
import {
  addText,
  downloadImage,
  downloadVideo,
  fixtures,
  openPosta,
  readSlideHash,
  setGuides,
  typeIntoEditingBox,
  uploadSlide,
} from "../posta-test-helpers";

// The deployed site, end to end: the latest version is what's served, and
// editing, video playback and every export work in a real browser.
test("the live site serves the latest Posta and every export works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openPosta(page);
  await setGuides(page, false);

  // The latest version, with a read-only release history (no frozen copies deployed).
  const menu = page.getByRole("button", { name: "Posta version" });
  await expect(menu).toContainText(`v${latestPostaVersion}`);
  await menu.click();
  await expect(page.getByText("Release history", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  // Text, then an image export.
  await addText(page);
  await typeIntoEditingBox(page, "Live check");
  const png = await downloadImage(page);
  expect(png.suggestedFilename()).toMatch(/\.png$/u);
  expect(readFileSync((await png.path())!).subarray(1, 4).toString("latin1")).toBe("PNG");

  // A video (fragmented MP4) shows and plays.
  await uploadSlide(page, 1, fixtures.clipFragmented);
  const play = page.getByRole("button", { exact: true, name: "Play playback" });
  if (await play.isVisible()) await play.click();
  const first = await readSlideHash(page, 1);
  await expect.poll(() => readSlideHash(page, 1), { timeout: 10_000 }).not.toBe(first);

  // MP4 and GIF exports download real files.
  const mp4 = await downloadVideo(page);
  expect(readFileSync((await mp4.path())!).subarray(4, 8).toString("latin1")).toBe("ftyp");
  const gifDownload = page.waitForEvent("download");
  await page.getByRole("button", { exact: true, name: "Export GIF" }).click();
  const gif = await gifDownload;
  expect(readFileSync((await gif.path())!).subarray(0, 6).toString("latin1")).toBe("GIF89a");

  expect(errors).toEqual([]);
});
