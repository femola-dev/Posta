import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";

import {
  chooseFormat,
  commitField,
  downloadImage,
  fixtures,
  mediaPanel,
  openPosta,
  selectSlide,
  selectionPanel,
  setGuides,
  setSlideCount,
  uploadSlide,
} from "./posta-test-helpers";

const footerNote = (page: Page) => page.locator("[data-slot=panel-actions-note]");

/** Turns the timeline on and matches it to the clip, so the clip's slide exports as video. */
async function timelineToClip(page: Page): Promise<void> {
  const timeline = page.getByRole("switch", { exact: true, name: "Timeline" });
  // Right after an upload the panel may still be scrolling; Safari can drop the first click.
  await expect(async () => {
    if (!(await timeline.isChecked())) await timeline.click();
    await expect(timeline).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await mediaPanel(page).getByRole("button", { name: "Match timeline to clip length" }).click();
}

/** The top-left pixel of each PNG, decoded in the browser. */
async function cornerColors(page: Page, pngs: readonly Uint8Array[]): Promise<number[][]> {
  return page.evaluate(async (images) => Promise.all(images.map(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(5, 5, 1, 1).data].slice(0, 3);
  })), pngs.map((bytes) => Buffer.from(bytes).toString("base64")));
}

test("Export all slides saves every slide, in order, as posta-01.png, posta-02.png, posta-03.mp4 in one zip", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setGuides(page, false);
  await setSlideCount(page, 3);
  // Slides 1 and 2 get their own backgrounds so their order shows in the files.
  await selectSlide(page, 1);
  await commitField(page, selectionPanel(page), "Slide 1 background hex", "#0000FF");
  await selectSlide(page, 2);
  await commitField(page, selectionPanel(page), "Slide 2 background hex", "#FF0000");
  // Slide 3 plays a clip, so it exports as video.
  await uploadSlide(page, 3, fixtures.clip);
  await timelineToClip(page);

  // The footer says what each button saves.
  await selectSlide(page, 2);
  await expect(footerNote(page)).toHaveText(
    "PNG and MP4: slide 2 only. GIF: all 3 slides. Export all slides: one file per slide, zipped.",
  );
  const footer = page.getByRole("button", { name: /^Export (PNG|MP4|GIF|all slides)$/u });
  await expect(footer).toHaveText(["Export PNG", "Export MP4", "Export GIF", "Export all slides"]);

  // A single-slide export is named after its slide.
  const single = await downloadImage(page);
  expect(single.suggestedFilename()).toBe("posta-02.png");

  const downloading = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { exact: true, name: "Export all slides" }).click();
  // Progress names the slide being exported.
  await expect(page.locator("[data-slot=panel-export-status]")).toContainText(/Slide \d of 3/u);
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("posta-slides.zip");
  const files = unzipSync(readFileSync((await download.path())!));
  const names = Object.keys(files);
  expect(names.slice(0, 2)).toEqual(["posta-01.png", "posta-02.png"]);
  expect(names[2]).toMatch(/^posta-03\.(mp4|webm)$/u);
  expect(names).toHaveLength(3);
  // The images are the right slides, at full size, in order.
  const [blue, red] = await cornerColors(page, [files["posta-01.png"]!, files["posta-02.png"]!]);
  expect(blue).toEqual([0, 0, 255]);
  expect(red).toEqual([255, 0, 0]);
  const video = files[names[2]!]!;
  if (names[2]!.endsWith(".mp4")) expect(Buffer.from(video.subarray(4, 8)).toString("latin1")).toBe("ftyp");
  expect(video.byteLength).toBeGreaterThan(1000);
  await expect(page.locator("[data-slot=panel-export-status]")).toHaveCount(0);
});

test("Export all slides can be cancelled; nothing is saved", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setGuides(page, false);
  // A video slide first keeps the export busy long enough to cancel.
  await uploadSlide(page, 1, fixtures.clip);
  await timelineToClip(page);
  await setSlideCount(page, 2);
  let downloads = 0;
  page.on("download", () => { downloads += 1; });
  await page.getByRole("button", { exact: true, name: "Export all slides" }).click();
  const status = page.locator("[data-slot=panel-export-status]");
  await expect(status).toContainText("Slide 1 of 2");
  await status.getByRole("button", { exact: true, name: "Cancel export" }).click();
  await expect(status).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(downloads).toBe(0);
  // The next export runs normally.
  await selectSlide(page, 1);
  const single = await downloadImage(page);
  expect(single.suggestedFilename()).toBe("posta-01.png");
});
