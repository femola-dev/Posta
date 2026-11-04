import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import {
  downloadImage,
  chooseFormat,
  commitField,
  field,
  insertVector,
  openPosta,
  selectSlide,
  selectionPanel,
  setChoice,
  setGuides,
  setSlideCount,
  slideEditor,
  gifFrameCount,
  waitForSelectionReveal,
  exportFromFooter,
  openExportMenu,
  selectedLayers,
  slidesPanel,
} from "./posta-test-helpers";

async function chooseExportFormat(page: import("@playwright/test").Page, label: "Image" | "Video" | "GIF"): Promise<void> {
  await page.getByRole("combobox", { name: "Export format" }).click();
  await page.getByRole("option", { exact: true, name: label }).click();
}

const sectionTitles = (page: import("@playwright/test").Page) =>
  page.locator("[data-toolcraft-controls-panel-shell] [data-slot=control-section-header]").allInnerTexts();

test("Settings holds Canvas settings and one Export settings dropdown; the footer exports PNG, MP4, GIF and all slides", async ({ page }) => {
  await openPosta(page);
  const titles = (await sectionTitles(page)).map((title) => title.trim().toUpperCase());
  expect(titles.filter((title) => title.startsWith("SETTINGS"))).toHaveLength(1);
  for (const old of ["IMAGE EXPORT", "VIDEO EXPORT", "GIF SETTINGS"]) expect(titles.some((title) => title.startsWith(old))).toBe(false);
  const settings = page.locator("[data-toolcraft-controls-section-group='settings']");
  await expect(settings.locator("[data-toolcraft-controls-subsection]")).toHaveText(["Canvas settings", "Export settings"]);
  // The dropdown shows one format's options at a time; Image first.
  const format = settings.getByRole("combobox", { name: "Export format" });
  await expect(format).toContainText("Image");
  await expect(settings.getByText("Resolution", { exact: true })).toBeVisible();
  await expect(settings.getByText("Seconds per slide", { exact: true })).toHaveCount(0);
  await chooseExportFormat(page, "GIF");
  await expect(settings.getByText("Seconds per slide", { exact: true })).toBeVisible();
  await expect(settings.getByText("Loop forever", { exact: true })).toBeVisible();
  await chooseExportFormat(page, "Video");
  await expect(settings.getByText("Seconds per slide", { exact: true })).toHaveCount(0);
  await expect(field(page, "export.video.format")).toBeVisible();
  // Every export is in the footer's Export as menu: the selected slide's
  // PNG and MP4, then the GIF and every slide in one zip.
  await expect(await openExportMenu(page)).toHaveText([/^PNG\s*Slide 1$/u, /^MP4\s*Slide 1$/u, /^GIF\s*All slides, one animated GIF$/u, /^All slides\s*Each slide as its own file, in a \.zip$/u]);
  await page.keyboard.press("Escape");
  // One header collapses everything.
  await page.getByRole("button", { exact: true, name: "Collapse Settings section" }).click();
  await expect(settings.locator("[data-toolcraft-controls-subsection]").first()).toBeHidden();
});

test("Export GIF saves every selected slide, in order, as one animated GIF", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setGuides(page, false);
  await setSlideCount(page, 3);
  // Give slide 2 its own background so the frames differ.
  await selectSlide(page, 2);
  await commitField(page, slidesPanel(page), "Slide 2 background hex", "#FF0000");
  await page.getByRole("button", {name:"Select slide 1",exact:true}).click();
  await page.keyboard.press("ControlOrMeta+A");
  await chooseExportFormat(page, "GIF");
  await setChoice(page, "export.gif.width", "540 px");
  const downloading = page.waitForEvent("download");
  await exportFromFooter(page, "GIF");
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("posta-carousel.gif");
  const bytes = readFileSync((await download.path())!);
  expect(bytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");
  // Decode it in the browser: three 540×675 frames, slide 2 red.
  const frames = await page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const decoder = new ImageDecoder({ data, type: "image/gif" });
    await decoder.tracks.ready;
    // Safari counts a GIF's frames only once it has read the whole file.
    await decoder.completed;
    const count = decoder.tracks.selectedTrack!.frameCount;
    const result: { color: number[]; height: number; ms: number; width: number }[] = [];
    for (let i = 0; i < count; i += 1) {
      const { image } = await decoder.decode({ frameIndex: i });
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      result.push({ color: [...ctx.getImageData(5, 5, 1, 1).data].slice(0, 3), height: image.displayHeight, ms: (image.duration ?? 0) / 1000, width: image.displayWidth });
      image.close();
    }
    return result;
  }, bytes.toString("base64"));
  // Safari's ImageDecoder reports only a GIF's first frame; count them from the file.
  expect(gifFrameCount(bytes)).toBe(3);
  test.skip(frames.length !== 3, "this browser's ImageDecoder reads only the first GIF frame");
  expect(frames).toHaveLength(3);
  expect(frames.map((frame) => [frame.width, frame.height])).toEqual([[540, 675], [540, 675], [540, 675]]);
  expect(frames[0]!.color).toEqual([0, 0, 0]);
  expect(frames[1]!.color[0]).toBeGreaterThan(240);
  expect(frames[1]!.color[1]).toBeLessThan(15);
  expect(frames[0]!.ms).toBe(2000);
});

test("Selection: Position grid, and Alignment against the slide or the group", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const selection = selectionPanel(page);
  // Let the panel finish scrolling to Selection before clicking in it.
  await waitForSelectionReveal(page);
  await expect(selection.getByText("Position", { exact: true })).toBeVisible();
  await expect(selection.getByText("Alignment", { exact: true })).toBeVisible();
  // One element lines up with the slide.
  await selection.getByRole("button", { exact: true, name: "Align right edges" }).click();
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveValue("840");
  await selection.getByRole("button", { exact: true, name: "Align top edges" }).click();
  await expect(selection.getByRole("textbox", { exact: true, name: "Y" })).toHaveValue("0");
  await selection.getByRole("button", { exact: true, name: "Align vertical centers" }).click();
  await expect(selection.getByRole("textbox", { exact: true, name: "Y" })).toHaveValue("870");

  // Several line up with each other.
  await insertVector(page, "Shapes", "Ellipse");
  await commitField(page, selection, "X", "100");
  await commitField(page, selection, "Y", "100");
  const shapes = page.locator("[data-posta-slide='1'] [data-posta-vector]");
  await shapes.last().click();
  await shapes.first().click({ modifiers: ["Shift"] });
  await expect(selectedLayers(page)).toHaveCount(2);
  await selection.getByRole("button", { exact: true, name: "Align left edges" }).click();
  await selection.getByRole("button", { exact: true, name: "Align top edges" }).click();
  // The group's box is now one shape wide and tall.
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveValue("100");
  await expect(selection.getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selection.getByRole("textbox", { exact: true, name: "Height" })).toHaveValue("180");
});

test("every slide starts on the pixel grid, at any zoom", async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 3);
  await setChoice(page, "canvas.workspaceBackground", "Pixel grid");
  const grid = page.locator("[data-posta-pixel-grid]");
  await expect(grid).toHaveCount(1);
  for (const zoomClicks of [0, 1, 3]) {
    for (let i = 0; i < zoomClicks; i += 1) await page.getByRole("button", { exact: true, name: "Zoom in" }).click();
    const gridBox = (await grid.boundingBox())!;
    const cell = Number(await grid.getAttribute("data-cell"));
    const originX = gridBox.x + Number(await grid.getAttribute("data-origin-x"));
    const originY = gridBox.y + Number(await grid.getAttribute("data-origin-y"));
    for (const n of [1, 2, 3]) {
      const slide = (await slideEditor(page, n).boundingBox())!;
      const cellsX = (slide.x - originX) / cell;
      const cellsY = (slide.y - originY) / cell;
      expect(Math.abs(cellsX - Math.round(cellsX))).toBeLessThan(0.05);
      expect(Math.abs(cellsY - Math.round(cellsY))).toBeLessThan(0.05);
    }
  }
});

test("a quick PNG export says it finished", async ({ page }) => {
  await openPosta(page);
  await expect(await openExportMenu(page)).toContainText(["Slide 1"]);
  await page.keyboard.press("Escape");
  const download = await downloadImage(page);
  expect(download.suggestedFilename()).toMatch(/\.png$/u);
  await expect(page.locator('[data-slot="panel-export-done"]')).toHaveText("Export finished.");
});
