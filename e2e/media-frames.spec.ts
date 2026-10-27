import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fixtures, openPosta, openMediaLibrary, setGuides, settledCanvasHash, downloadImage, mediaPanel, selectSlide, setSlideCount, uploadSlide, reloadPosta } from './posta-test-helpers';

test('uploads create multiple frames, library replaces and deletes, exports preserve the background', async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  const input = page.locator('[data-posta-media-input]');
  await input.setInputFiles([fixtures.photo, fixtures.clip]);
  const library = page.getByRole('dialog', { name: 'Uploaded media' });
  await expect(library).toBeVisible();
  const frames = page.locator('[data-posta-media-frame]');
  // Each video is opened and decoded once before it is added; allow for it.
  await expect(frames).toHaveCount(2, { timeout: 15_000 });
  await expect(library.locator('[data-media-library-item]')).toHaveCount(2);
  await expect(mediaPanel(page)).toContainText('Clip start');
  await library.getByRole('button', { name: 'Close media library' }).click();
  const slide = (await page.locator('[data-posta-slide="1"]').boundingBox())!;
  const first = frames.first();
  const initial = (await first.boundingBox())!;
  expect(initial.width).toBeLessThan(slide.width * 0.8);
  expect(initial.height).toBeLessThan(slide.height * 0.8);
  // Move the top frame and resize it with its handle.
  const second = frames.nth(1);
  const before = (await second.boundingBox())!;
  await second.click({ position: { x: before.width / 2, y: before.height / 2 } });
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 25, before.y + before.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  const moved = (await second.boundingBox())!;
  expect(moved.x - before.x).toBeCloseTo(25, 0);
  const handle = (await page.getByLabel('Resize media frame', { exact: true }).boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 20, handle.y + handle.height / 2 + 10, { steps: 6 });
  await page.mouse.up();
  const resized = (await second.boundingBox())!;
  expect(resized.width - moved.width).toBeCloseTo(20, 0);
  await mediaPanel(page).getByRole('button', { name: /Uploaded media/ }).click();
  const row = library.locator('[data-media-library-item]').nth(1);
  const chooserPromise = page.waitForEvent('filechooser');
  await row.getByRole('button', { name: 'Replace', exact: true }).click();
  await (await chooserPromise).setFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: readFileSync(fixtures.photo) });
  await expect(library).toContainText('replacement.png');
  await expect(frames).toHaveCount(2);
  await expect(library.locator('[data-media-library-item]')).toHaveCount(2);
  await library.getByRole('button', { name: 'Close media library' }).click();
  expect((await second.boundingBox())!.width).toBeCloseTo(resized.width, 0);
  await settledCanvasHash(page);
  const image = await downloadImage(page);
  const corner = await page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(5, 5, 1, 1).data];
  }, readFileSync((await image.path())!).toString('base64'));
  expect(corner).toEqual([0, 0, 0, 255]);
  await reloadPosta(page);
  // Reload restores media from IndexedDB before the editor mounts.
  await expect(frames).toHaveCount(2, { timeout: 15_000 });
  // With nothing selected the library opens from Insert.
  await openMediaLibrary(page);
  await library.getByRole('button', { name: 'Delete replacement.png', exact: true }).click();
  await library.getByRole('group', { name: 'Delete replacement.png?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(frames).toHaveCount(1);
  await expect(library.locator('[data-media-library-item]')).toHaveCount(1);
  // One undo brings back the file and its frame together.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(frames).toHaveCount(2);
  // Undo is outside the popover, so reopen it to inspect the restored files.
  await openMediaLibrary(page);
  await expect(library.locator('[data-media-library-item]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(frames).toHaveCount(1);
  await page.screenshot({ path: '/tmp/posta-media-library.png' });
});

test('media already uploaded can be imported into another slide, as often as needed', async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.photo);
  await setSlideCount(page, 2);
  await selectSlide(page, 2);
  await openMediaLibrary(page);
  const library = page.getByRole('dialog', { name: 'Uploaded media' });
  const item = library.locator('[data-media-library-item]');
  await expect(item).toHaveCount(1);
  // Delete is an icon in the card's top-right corner, and nothing scrolls sideways.
  const card = (await item.boundingBox())!;
  const remove = (await item.getByRole('button', { name: 'Delete posta-photo.png', exact: true }).boundingBox())!;
  expect(card.x + card.width - (remove.x + remove.width)).toBeLessThan(12);
  expect(remove.y - card.y).toBeLessThan(12);
  expect(await library.locator('[data-media-library-item]').first().evaluate((node) => {
    const list = node.parentElement!;
    return list.scrollWidth - list.clientWidth;
  })).toBeLessThanOrEqual(0);
  await item.getByRole('button', { name: 'Import into slide 2', exact: true }).click();
  await expect(page.locator('[data-posta-slide="2"] [data-posta-media-frame]')).toHaveCount(1);
  await expect(item).toContainText('Slide 1, 2');
  // Already on slide 2: nothing to import there now.
  await expect(item.getByRole('button', { name: /Import into slide/u })).toHaveCount(0);
  // Same size as the frame on slide 1.
  const sizes = await Promise.all([1, 2].map(async (n) => (await page.locator(`[data-posta-slide="${n}"] [data-posta-media-frame]`).boundingBox())!));
  expect(Math.round(sizes[1]!.width)).toBe(Math.round(sizes[0]!.width));
});

test('an uploaded image is an image: no video check, no "can\'t play" warning, no clip controls', async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await page.locator('[data-posta-media-input]').setInputFiles(fixtures.photo);
  await expect(page.locator('[data-posta-media-frame]')).toHaveCount(1);
  await page.getByRole('dialog', { name: 'Uploaded media' }).getByRole('button', { name: 'Close media library' }).click();
  const media = mediaPanel(page);
  await expect(media).toContainText('Image');
  // Re-render the inspector after the decoder would have failed on the PNG.
  await page.waitForTimeout(1500);
  await media.getByRole('radio', { name: 'Fill' }).or(media.getByRole('button', { name: 'Fill', exact: true })).first().click();
  await expect(media).not.toContainText("can't play");
  await expect(media).not.toContainText('Clip start');
});
