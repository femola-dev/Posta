import { expect, test, type Page } from "@playwright/test";

import { fixtures, mediaPanel, openPosta, readSlideHash, setGuides, uploadSlide } from "./posta-test-helpers";

/** How much of slide 1 is lit (not the black background), 0..1. */
async function litShare(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-posta-slide="1"] canvas')!;
    const probe = new OffscreenCanvas(54, 68);
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, 0, 0, 54, 68);
    const data = ctx.getImageData(0, 0, 54, 68).data;
    let lit = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! + data[i + 1]! + data[i + 2]! > 90) lit += 1;
    return lit / (data.length / 4);
  });
}

test("a fragmented MP4 (downloads, screen recordings) shows on the slide and plays", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.clipFragmented);
  // The frame shows the video, not a black box.
  await expect.poll(() => litShare(page)).toBeGreaterThan(0.1);
  // Playback moves the white block: the slide changes over time.
  const play = page.getByRole("button", { exact: true, name: "Play playback" });
  if (await play.isVisible()) await play.click();
  const first = await readSlideHash(page, 1);
  await expect.poll(() => readSlideHash(page, 1), { timeout: 5000 }).not.toBe(first);
});

test("a file that isn't a playable video is refused with the reason, not a black frame", async ({ page }) => {
  await openPosta(page);
  await page.locator("input[data-posta-media-input]").setInputFiles({ buffer: Buffer.from("not really a video"), mimeType: "video/mp4", name: "broken.mp4" });
  await expect(mediaPanel(page).or(page.locator("body"))).toContainText('"broken.mp4": This video file could not be read');
  await expect(page.locator("[data-posta-media-frame]")).toHaveCount(0);
});
