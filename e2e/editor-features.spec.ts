import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openPosta, setSlideCount, insertVector, selectionPanel, commitField, uploadSlide, fixtures, selectSlide, setGuides } from "./posta-test-helpers";

/** Counts the image frames in a GIF file. */
function gifFrameCount(bytes: Buffer): number {
  let offset = 13 + ((bytes[10]! & 128) ? 3 * (2 ** ((bytes[10]! & 7) + 1)) : 0), frames = 0;
  const skipBlocks = () => { while (bytes[offset]) offset += bytes[offset]! + 1; offset++; };
  while (offset < bytes.length && bytes[offset] !== 0x3b) {
    const marker = bytes[offset++];
    if (marker === 0x21) { offset++; skipBlocks(); }
    else if (marker === 0x2c) {
      frames++; const packed = bytes[offset + 8]!; offset += 9;
      if (packed & 128) offset += 3 * (2 ** ((packed & 7) + 1));
      offset++; skipBlocks();
    } else throw new Error(`Unexpected GIF block ${marker}`);
  }
  return frames;
}

test("custom format and whole-slide selection/deletion", async ({ page }) => {
  await openPosta(page);
  await page.getByRole("button", {name: "Custom", exact: true}).click();
  await commitField(page, page.locator('[data-posta-slides]'), "Slide width", "800");
  await commitField(page, page.locator('[data-posta-slides]'), "Slide height", "600");
  await expect(page.locator('[data-posta-slides]')).toContainText('800 × 600');
  await expect(page.getByText('Infinity canvas', {exact:true})).toHaveCount(0);
  await expect(page.getByText('Canvas width', {exact:true})).toHaveCount(0);
  await setSlideCount(page, 3);
  await page.getByRole('button', {name:'Select slide 1', exact:true}).click();
  await page.getByRole('button', {name:'Select slide 2', exact:true}).click({modifiers:['Shift']});
  await expect(page.locator('[data-slide-selected]')).toHaveCount(2);
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name:'Export GIF', exact:true}).click();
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
  await page.getByRole('menuitem', {name:'Move backwards'}).click();
  await expect(shapes.first()).toHaveCSS('z-index', '2');
  await shapes.first().click();
  await page.keyboard.down('Shift');
  await expect(page.locator('[data-posta-spacing]')).toBeVisible();
  await expect(page.locator('[data-posta-spacing] text')).toHaveCount(4);
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-posta-spacing]')).toHaveCount(0);
  const opacity = selectionPanel(page).getByRole('slider', {name:'Opacity', exact:true});
  await opacity.focus(); await page.keyboard.press('Home');
  await expect(opacity).toHaveAttribute('aria-valuenow','0');
  await page.reload();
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

test("icon families browse and preview real SVG data", async ({page}) => {
  await page.route(/^https:\/\/api\.(iconify\.design|simplesvg\.com|unisvg\.com)\//, route => {
    const url = new URL(route.request().url());
    if(url.pathname === '/collection') return route.fulfill({json:{uncategorized:['heart'], info:{name:'Lucide',license:{title:'ISC'}}}});
    return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h20v20H2z"/></svg>'});
  });
  await openPosta(page);
  await page.getByRole('button',{name:'Icons',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Icon family'})).toBeVisible();
  const tile = page.getByRole('button',{name:'Insert lucide:heart',exact:true});
  await expect(tile.locator('[data-mask]')).toHaveAttribute('style', /data:image\/svg/);
  await tile.click();
  await expect(page.locator('[data-posta-vector]')).toHaveCount(1);
});

test("clicking empty slide space only picks the working slide: GIF exports every slide and Delete keeps it", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  await selectSlide(page, 2);
  await expect(page.locator('[data-slide-selected]')).toHaveCount(0);
  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  await expect(page.locator('[data-posta-slide]')).toHaveCount(3);
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name:'Export GIF', exact:true}).click();
  expect(gifFrameCount(readFileSync((await (await download).path())!))).toBe(3);
});
