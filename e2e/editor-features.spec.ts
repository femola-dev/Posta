import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openPosta, setSlideCount, insertVector, selectionPanel, commitField, uploadSlide, fixtures, gifFrameCount, selectSlide, setGuides, exportFromFooter, reloadPosta } from "./posta-test-helpers";


test("custom format and whole-slide selection/deletion", async ({ page }) => {
  await openPosta(page);
  await page.getByRole("button", {name: "Custom", exact: true}).click();
  await commitField(page, page.locator('[data-posta-slides]'), "Slide width", "800");
  await commitField(page, page.locator('[data-posta-slides]'), "Slide height", "600");
  await expect(page.locator('[data-posta-slides]')).toContainText('800 × 600');
  await expect(page.getByText('Canvas width', {exact:true})).toHaveCount(0);
  // Canvas settings keep Clip slides (Infinity canvas, inverted) and the Timeline switch.
  await expect(page.getByRole('switch', {name:'Clip slides', exact:true})).toBeChecked();
  await expect(page.getByRole('switch', {name:'Timeline', exact:true})).toHaveCount(1);
  await setSlideCount(page, 3);
  await page.getByRole('button', {name:'Select slide 1', exact:true}).click();
  await page.getByRole('button', {name:'Select slide 2', exact:true}).click({modifiers:['Shift']});
  await expect(page.locator('[data-slide-selected]')).toHaveCount(2);
  const download = page.waitForEvent('download');
  await exportFromFooter(page, 'GIF');
  const gif = await download;
  expect(gif.suggestedFilename()).toBe('posta-carousel.gif');
  expect(gifFrameCount(readFileSync((await gif.path())!))).toBe(2);
  await page.getByRole('button', {name:'Select slide 2', exact:true}).focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-posta-slide]')).toHaveCount(1);
  await page.getByRole('button', {name:'Undo', exact:true}).click();
  await expect(page.locator('[data-posta-slide]')).toHaveCount(3);
});

test("layer arrangement, opacity and temporary spacing rulers", async ({page}) => {
  await openPosta(page); await setGuides(page, false);
  await insertVector(page, 'Shapes', 'Rectangle');
  await insertVector(page, 'Shapes', 'Ellipse');
  const shapes = page.locator('[data-posta-vector]');
  await shapes.last().click({button:'right'});
  await page.getByRole('menuitem', {name:'Send backward'}).click();
  await expect(shapes.first()).toHaveCSS('z-index', '2');
  await shapes.first().click();
  await page.keyboard.down('Shift');
  await expect(page.locator('[data-posta-spacing]')).toBeVisible();
  await expect(page.locator('[data-posta-spacing] text')).toHaveCount(4);
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-posta-spacing]')).toHaveCount(0);
  const opacity = selectionPanel(page).getByRole('textbox', {name:'Color opacity', exact:true});
  await opacity.fill('0'); await opacity.press('Enter');
  await expect(opacity).toHaveValue('0');
  await reloadPosta(page);
  await expect(page.locator('[data-posta-vector]').first()).toHaveCSS('z-index','2');
});

test("Shift resize preserves media proportions", async ({page}) => {
  await openPosta(page); await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.photo);
  const box = page.locator('[data-posta-media-frame]');
  const before = (await box.boundingBox())!;
  const handle = (await page.getByLabel('Resize media frame', {exact:true}).boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down(); await page.mouse.move(handle.x + 50, handle.y + 18, {steps:5}); await page.mouse.up();
  await page.keyboard.up('Shift');
  const after = (await box.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width);
  expect(after.width / after.height).toBeCloseTo(before.width / before.height, 2);
});

test("Phosphor icons preview real SVG data and insert", async ({page}) => {
  await openPosta(page);
  await page.getByRole('button',{name:'Icons',exact:true}).click();
  const tile = page.getByRole('button',{name:'Insert ph:heart',exact:true});
  await expect(tile.locator('[data-mask]')).toHaveAttribute('style', /data:image\/svg/);
  await tile.click();
  await expect(page.locator('[data-posta-vector]')).toHaveCount(1);
});

test("clicking empty slide space selects that slide for GIF export and deletion", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  await selectSlide(page, 2);
  await expect(page.locator('[data-slide-selected]')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await exportFromFooter(page, 'GIF');
  expect(gifFrameCount(readFileSync((await (await download).path())!))).toBe(1);
  await selectSlide(page, 2);
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-posta-slide]')).toHaveCount(2);
});

test("a HEIC photo the browser can't open is named, with what to do instead", async ({ page }) => {
  await openPosta(page);
  await page.locator("input[data-posta-media-input]").setInputFiles({ buffer: Buffer.from("not really a photo"), mimeType: "image/heic", name: "IMG_0001.HEIC" });
  await expect(page.getByText('"IMG_0001.HEIC" is a HEIC photo, which this browser can\'t open. Save it as JPEG or PNG, then upload it again.')).toBeVisible();
});
