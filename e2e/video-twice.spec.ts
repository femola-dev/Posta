import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { downloadImage, fixtures, openPosta, setGuides, uploadSlide } from "./posta-test-helpers";

// One video placed twice on a slide: each placement has its own decoder, so
// neither steals the other's position or draws a frame the other closed.

type Point = Readonly<{ x: number; y: number }>;

/** A point inside each media frame that the other frame doesn't cover, as slide fractions. */
async function framePoints(page: Page): Promise<[Point, Point]> {
  const frames = page.locator('[data-posta-slide="1"] [data-posta-media-frame]');
  // The second upload can still be landing (slower in WebKit).
  await expect(frames).toHaveCount(2);
  const boxes = await frames.evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = (node as HTMLElement).style;
      const value = (name: "height" | "left" | "top" | "width") => Number.parseFloat(style[name]) / 100;
      return { height: value("height"), width: value("width"), x: value("left"), y: value("top") };
    }));
  expect(boxes).toHaveLength(2);
  const [first, second] = boxes as [typeof boxes[0], typeof boxes[0]];
  // The second upload is staggered down-right: sample the first near its
  // top-left corner and the second near its bottom-right corner.
  return [
    { x: first.x + first.width * 0.01, y: first.y + first.height * 0.01 },
    { x: second.x + second.width * 0.99, y: second.y + second.height * 0.99 },
  ];
}

/** Whether each point of the preview canvas shows video (not the black slide). */
async function litInPreview(page: Page, points: readonly Point[]): Promise<boolean[]> {
  return page.evaluate((samples) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-posta-slide="1"] canvas')!;
    const probe = new OffscreenCanvas(canvas.width, canvas.height);
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, 0, 0);
    return samples.map(({ x, y }) => {
      const [r, g, b] = ctx.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data;
      return r! + g! + b! > 90;
    });
  }, points);
}

test("one video placed twice on a slide plays in both places and exports in both", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.clip);
  await uploadSlide(page, 1, fixtures.clip);
  const points = await framePoints(page);

  const play = page.getByRole("button", { exact: true, name: "Play playback" });
  if (await play.isVisible()) await play.click();
  // Throughout playback both placements keep showing frames.
  for (let sample = 0; sample < 8; sample += 1) {
    await expect.poll(() => litInPreview(page, points)).toEqual([true, true]);
    await page.waitForTimeout(150);
  }

  const pause = page.getByRole("button", { exact: true, name: "Pause playback" });
  if (await pause.isVisible()) await pause.click();
  const image = await downloadImage(page);
  const exported = await page.evaluate(async ({ base64, samples }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return samples.map(({ x, y }) => {
      const [r, g, b] = ctx.getImageData(Math.floor(x * bitmap.width), Math.floor(y * bitmap.height), 1, 1).data;
      return r! + g! + b! > 90;
    });
  }, { base64: readFileSync((await image.path())!).toString("base64"), samples: points });
  expect(exported).toEqual([true, true]);
});
