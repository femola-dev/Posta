import { expect, test } from "@playwright/test";
import { openPosta, settledCanvasHash, reloadPosta } from "./posta-test-helpers";

test("ruler guides track slide coordinates and remain editor-only", async ({ page }) => {
  await openPosta(page);
  const before = await settledCanvasHash(page);
  const slide = page.locator('[data-posta-slide="1"]');
  const box = (await slide.boundingBox())!;
  const x = box.x + box.width * 0.4;
  const y = box.y + box.height * 0.4;
  const top = (await page.getByRole("button", { name: /^Top ruler:/ }).boundingBox())!;
  const left = (await page.getByRole("button", { name: /^Left ruler:/ }).boundingBox())!;
  await page.mouse.move(x, top.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
  await page.mouse.move(left.x + 12, y + 30);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 8 });
  await page.mouse.up();
  const horizontal = page.locator('[data-posta-guide="y"]');
  const vertical = page.locator('[data-posta-guide="x"]');
  await expect(horizontal).toHaveCount(1);
  await expect(vertical).toHaveCount(1);
  await expect(vertical).toHaveCSS('cursor', 'ew-resize');
  await expect(horizontal).toHaveCSS('cursor', 'ns-resize');
  expect(await vertical.evaluate((node) => getComputedStyle(node, '::after').cursor)).toBe('ew-resize');
  await vertical.click({ button: 'right', position: { x: 4, y: 150 } });
  await expect(page.getByRole('menuitem', { name: 'Delete ruler' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Delete ruler' })).toBeHidden();
  await expect(vertical).toHaveCount(1);
  // 40% of 1080, give or take the pointer's whole-pixel rounding (Safari).
  expect(Math.abs(Number(await vertical.getAttribute('data-position')) - 432)).toBeLessThanOrEqual(4);
  expect(await settledCanvasHash(page)).toBe(before);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const zoomed = (await slide.boundingBox())!;
  const guideBox = (await vertical.boundingBox())!;
  expect(Math.abs(guideBox.x + guideBox.width / 2 - (zoomed.x + zoomed.width * 0.4))).toBeLessThan(2);
  // Moving an existing guide changes its slide coordinate, not the viewport.
  const startPosition = Number(await vertical.getAttribute('data-position'));
  await page.mouse.move(guideBox.x + guideBox.width / 2, 400);
  await page.mouse.down();
  await page.mouse.move(guideBox.x + guideBox.width / 2 + zoomed.width / 1080 * 20, 400, { steps: 6 });
  await page.mouse.up();
  // 20 slide px further (give or take the pointer's whole-pixel rounding).
  await expect.poll(async () => Math.abs(Number(await vertical.getAttribute('data-position')) - startPosition - 20)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: '/tmp/posta-rulers-guides.png' });
  const moved = Number(await vertical.getAttribute('data-position'));
  await vertical.focus();
  await page.keyboard.press('ArrowRight');
  await expect(vertical).toHaveAttribute('data-position', String(moved + 1));
  await reloadPosta(page);
  await expect(vertical).toHaveAttribute('data-position', String(moved + 1));
  // Drag the horizontal guide back onto the ruler to delete it.
  const horizontalBox = (await horizontal.boundingBox())!;
  await page.mouse.move(450, horizontalBox.y + horizontalBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(450, 12, { steps: 8 });
  await page.mouse.up();
  await expect(horizontal).toHaveCount(0);
  await vertical.click({ button: 'right', position: { x: 4, y: 150 } });
  await page.getByRole('menuitem', { name: 'Delete ruler' }).click();
  await expect(vertical).toHaveCount(0);
  // Escape cancels creating a guide.
  await page.mouse.move(450, 12);
  await page.mouse.down();
  await page.mouse.move(450, 300);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(horizontal).toHaveCount(0);
  await page.screenshot({ path: '/tmp/posta-rulers.png' });
});
