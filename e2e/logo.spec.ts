import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { downloadImage, fixtures, openPosta, setGuides, setSlideCount, uploadToTarget } from './posta-test-helpers';

test('logo controls merge, logos move and resize freely per slide, and export keeps their placement', async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  // The logo file lives in Brand; there are no separate logo sections.
  await expect(page.getByRole('button', { name: 'Collapse Brand section', exact: true })).toHaveCount(1);
  for (const title of ['Brand colors', 'Logo size', 'Logo', 'Logo file']) {
    await expect(page.getByRole('button', { name: `Collapse ${title} section`, exact: true })).toHaveCount(0);
  }
  await setSlideCount(page, 2);
  await uploadToTarget(page, 'logo.file', fixtures.logo);
  const logo = page.locator('[data-posta-slide="1"] [data-posta-logo]');
  const other = page.locator('[data-posta-slide="2"] [data-posta-logo]');
  await expect(logo).toHaveAttribute('data-selected', '');
  await expect(other).toHaveCount(1);
  const before = (await logo.boundingBox())!;
  const otherBefore = (await other.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 45, before.y + before.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  const moved = (await logo.boundingBox())!;
  expect(moved.x - before.x).toBeCloseTo(45, 0);
  expect(moved.y - before.y).toBeCloseTo(30, 0);
  const handle = (await page.getByLabel('Resize logo', { exact: true }).boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 30, handle.y + handle.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  const resized = (await logo.boundingBox())!;
  expect(resized.width).toBeGreaterThan(moved.width + 20);
  expect(resized.width / resized.height).toBeCloseTo(2.5, 2);
  expect((await other.boundingBox())!.width).toBeCloseTo(otherBefore.width, 0);
  expect((await other.boundingBox())!.x).toBeCloseTo(otherBefore.x, 0);
  const slide = (await page.locator('[data-posta-slide="1"]').boundingBox())!;
  const sample = { x: (resized.x + resized.width * 0.7 - slide.x) / slide.width, y: (resized.y + resized.height * 0.5 - slide.y) / slide.height };
  const download = await downloadImage(page);
  const pixel = await page.evaluate(async ({ base64, sample }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(Math.floor(bitmap.width * sample.x), Math.floor(bitmap.height * sample.y), 1, 1).data];
  }, { base64: readFileSync((await download.path())!).toString('base64'), sample });
  expect(pixel).toEqual([20, 195, 142, 255]);
  await page.reload();
  await expect(logo).toHaveCount(1);
  expect((await logo.boundingBox())!.x).toBeCloseTo(resized.x, 0);
  expect((await logo.boundingBox())!.width).toBeCloseTo(resized.width, 0);
  await page.getByRole('switch', { name: 'Logo on this slide', exact: true }).uncheck();
  await expect(logo).toHaveCount(0);
  await expect(other).toHaveCount(1);
});
