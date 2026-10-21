import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  chooseFormat,
  downloadImage,
  downloadVideo,
  field,
  fixtures,
  mediaPanel,
  openPosta,
  readSlideHash,
  selectionPanel,
  selectSlide,
  setGuides,
  setSlideCount,
  slideEditor,
  slidesPanel,
  uploadSlide,
} from "./posta-test-helpers";

// Average color of a slide's canvas, sampled from its center.
async function slideCenterColor(page: Page, number: number): Promise<[number, number, number]> {
  return page.evaluate((n) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`[data-posta-slide="${n}"] canvas`)!;
    const probe = new OffscreenCanvas(1, 1);
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!] as [number, number, number];
  }, number);
}

async function setHexIn(page: Page, scopeName: string, hex: string, scope = slidesPanel(page)) {
  const input = scope.getByRole("textbox", { exact: true, name: `${scopeName} hex` });
  await input.fill(hex);
  await input.press("Enter");
}

test("format presets size every slide; carousel and margin controls are gone", async ({ page }) => {
  await openPosta(page);
  // A new workspace starts as a Reel.
  await expect(slidesPanel(page)).toContainText("Instagram reel : 1080 × 1920 px");
  await chooseFormat(page, "Story");
  await expect(slidesPanel(page)).toContainText("Instagram story : 1080 × 1920 px");
  await chooseFormat(page, "Reel");
  await expect(slidesPanel(page)).toContainText("Instagram reel : 1080 × 1920 px");
  const slide = (await slideEditor(page, 1).boundingBox())!;
  expect(slide.height / slide.width).toBeCloseTo(1920 / 1080, 1);
  await chooseFormat(page, "Carousel");
  await expect(slidesPanel(page)).toContainText("1080 × 1350 px");

  await expect(page.getByText("Carousel tools")).toHaveCount(0);
  await expect(page.getByText("Margin", { exact: true })).toHaveCount(0);
  await expect(field(page, "slides.guides").getByRole("switch")).toBeVisible();
});

test("slide count lays slides out side by side, each with a black default background", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  const boxes = await Promise.all([1, 2, 3].map(async (n) => (await slideEditor(page, n).boundingBox())!));
  expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x + boxes[0]!.width);
  expect(boxes[2]!.x).toBeGreaterThan(boxes[1]!.x + boxes[1]!.width);
  expect(boxes[1]!.y).toBeCloseTo(boxes[0]!.y, 0);
  for (const n of [1, 2, 3]) expect(await slideCenterColor(page, n)).toEqual([0, 0, 0]);

  // Background in Slides colors the selected slide; Apply to all copies it.
  await selectSlide(page, 1);
  await setHexIn(page, "Slide 1 background", "#204080");
  await expect.poll(() => slideCenterColor(page, 1)).toEqual([32, 64, 128]);
  expect(await slideCenterColor(page, 2)).toEqual([0, 0, 0]);
  await selectSlide(page, 2);
  await setHexIn(page, "Slide 2 background", "#FF0000");
  await expect.poll(() => slideCenterColor(page, 2)).toEqual([255, 0, 0]);
  expect(await slideCenterColor(page, 1)).toEqual([32, 64, 128]);
  // Selection has no background control any more.
  await expect(selectionPanel(page).getByRole("textbox", { name: /background hex/u })).toHaveCount(0);
  await selectSlide(page, 1);
  await slidesPanel(page).getByRole("button", { exact: true, name: "Apply to all slides" }).click();
  for (const n of [1, 2, 3]) await expect.poll(() => slideCenterColor(page, n)).toEqual([32, 64, 128]);
  await expect(slidesPanel(page).getByRole("button", { exact: true, name: "Apply to all slides" })).toHaveCount(0);

  // Fewer slides removes them from the end; it survives a reload.
  await setSlideCount(page, 2);
  await page.reload();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(2);
});

test("media goes on the selected slide and export saves the selected slide", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  const firstBefore = await readSlideHash(page, 1);
  await uploadSlide(page, 2, fixtures.photo);
  await expect.poll(() => slideCenterColor(page, 2)).not.toEqual([0, 0, 0]);
  expect(await readSlideHash(page, 1)).toBe(firstBefore);
  await uploadSlide(page, 3, fixtures.clip);
  await expect(mediaPanel(page)).toContainText("Clip start");

  // Slide 2 (photo) exports as an image of the photo, not slide 1's black.
  await selectSlide(page, 2);
  const image = await downloadImage(page);
  const center = await page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return { height: bitmap.height, pixel: [...ctx.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data], width: bitmap.width };
  }, readFileSync((await image.path())!).toString("base64"));
  expect(center.width / center.height).toBeCloseTo(1080 / 1920, 2);
  expect(center.pixel.slice(0, 3)).not.toEqual([0, 0, 0]);

  // Slide 3 (video) exports an MP4.
  await selectSlide(page, 3);
  await page.getByRole("switch", { exact: true, name: "Timeline" }).check();
  await mediaPanel(page).getByRole("button", { name: "Match timeline to clip length" }).click();
  const video = await downloadVideo(page);
  expect(video.suggestedFilename()).toMatch(/\.(mp4|webm)$/u);

  // Removing media leaves the background.
  await mediaPanel(page).getByRole("button", { name: /Uploaded media/ }).click();
  const library = page.getByRole("dialog", { name: "Uploaded media" });
  await library.getByRole("button", { name: "Delete posta-clip-h264.mp4", exact: true }).click();
  // Deleting asks first, naming the slides that use the file.
  const confirm = library.getByRole("group", { name: "Delete posta-clip-h264.mp4?" });
  await expect(confirm).toContainText("Used on slide 3.");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => slideCenterColor(page, 3)).toEqual([0, 0, 0]);
});

test("version menu in the top-left corner lists every build and opens frozen ones", async ({ page }) => {
  await openPosta(page);
  const trigger = page.getByRole("button", { name: "App version" });
  const box = (await trigger.boundingBox())!;
  expect(box.x).toBeLessThan(40);
  expect(box.y).toBeLessThan(40);
  await expect(trigger).toContainText(/v\d+(\.\d+)*/u);
  await expect(page.locator("[data-posta-version-menu]")).toHaveCount(1);
  await expect(field(page, "version.builds")).toHaveCount(0);

  await trigger.click();
  // Download / Open project come first, then the versions, newest (running) first.
  await expect(page.getByRole("menuitem").first()).toContainText("Download project");
  await expect(page.locator("[data-posta-version]").first()).toBeDisabled();
  await expect(page.locator('[data-posta-version="0.0.0.0"]')).toBeVisible();
  await page.locator('[data-posta-version="0.0.0.0"]').click();
  // Its own origin (storage), separate from the latest build and other copies.
  await page.waitForURL(/\/\/v0-0-0-0\.localhost:\d+\/builds\/v0\.0\.0\.0\//u);
  await expect(page.locator("#root > *").first()).toBeAttached();
});

test("work saved before versions were recorded opens in its saved format; a never-edited one becomes a Reel", async ({ page }) => {
  const saved = () => page.evaluate(() => localStorage.getItem("toolcraft:posta:state:v2") ?? "");
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await expect.poll(saved).toContain('"format":"carousel"');
  await expect.poll(saved).toContain(`"postaDataVersion":1`);
  // Saved by 0.3.8.0 or earlier: no version on the deck. A saved Carousel may
  // have been chosen, so it stays a Carousel.
  await page.evaluate(() => {
    const workspace = JSON.parse(localStorage.getItem("toolcraft:posta:state:v2")!);
    delete workspace.state.values["slides.deck"].postaDataVersion;
    localStorage.setItem("toolcraft:posta:state:v2", JSON.stringify(workspace));
    localStorage.removeItem("posta:reel-default:v1");
  });
  await page.reload();
  await expect(slidesPanel(page)).toContainText("Instagram carousel : 1080 × 1350 px");
  await expect.poll(saved).toContain(`"postaDataVersion":1`);
  // Slides never edited (no deck saved) on an old Carousel-sized canvas: a Reel, like any new workspace.
  await page.evaluate(() => {
    const workspace = JSON.parse(localStorage.getItem("toolcraft:posta:state:v2")!);
    delete workspace.state.values["slides.deck"];
    workspace.state.canvas.size = { height: 1350, unit: "px", width: 1080 };
    localStorage.setItem("toolcraft:posta:state:v2", JSON.stringify(workspace));
  });
  await page.reload();
  await expect(slidesPanel(page)).toContainText("Instagram reel : 1080 × 1920 px");
  await expect.poll(saved).toContain('"height":1920');
});
