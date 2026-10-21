import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addLogo, commitField, downloadImage, fixtures, insertPanel, openBrand, openPosta, selectSlide, selectionPanel, setGuides, setSlideCount, slideEditor, uploadLogo,
  selectedLayers,
} from './posta-test-helpers';

const placedLogos = (page: Page, slide: number) => page.locator(`[data-posta-slide="${slide}"] [data-posta-logo]`);

test('brand logos drop onto any slide, move and resize freely, and export keeps their placement', async ({ browserName, page }) => {
  await openPosta(page);
  await setGuides(page, false);
  // Logo files live in Insert > Brand; there are no logo or brand sections.
  await expect(insertPanel(page).getByRole('button', { name: 'Brand: logo and fonts', exact: true })).toHaveCount(1);
  for (const title of ['Brand', 'Brand colors', 'Logo size', 'Logo', 'Logo file']) {
    await expect(page.getByRole('button', { name: `Collapse ${title} section`, exact: true })).toHaveCount(0);
  }
  await setSlideCount(page, 2);
  await uploadLogo(page, fixtures.logo);
  // Uploading only adds the file to Brand; nothing lands on a slide by itself.
  const brand = await openBrand(page);
  const tile = brand.getByRole('button', { name: /^Add posta-logo\.svg/u });
  await expect(tile).toBeVisible();
  await expect(page.locator('[data-posta-logo]')).toHaveCount(0);
  await expect(brand.getByRole('switch')).toHaveCount(0);

  // Drag the logo from Brand onto slide 2, then click it in for slide 1.
  // Drop near slide 2's top-left corner, clear of the popover: adding slides
  // leaves the view alone, so scroll slide 2 out from under it first.
  const popover = (await tile.boundingBox())!;
  const second = (await slideEditor(page, 2).boundingBox())!;
  if (second.x + 60 > popover.x - 120) {
    await page.mouse.move(40, second.y + second.height / 2);
    await page.mouse.wheel(second.x + 60 - (popover.x - 120), 0);
  }
  await tile.dragTo(slideEditor(page, 2), { targetPosition: { x: 40, y: 40 } });
  await expect(placedLogos(page, 2)).toHaveCount(1);
  await expect(placedLogos(page, 2)).toHaveAttribute('data-selected', '');
  await expect(page.locator('[data-posta-layers]')).toContainText('Layers · slide 2');
  await expect(selectedLayers(page)).toHaveText(['Logo']);
  await page.keyboard.press('Escape');
  // Playwright's simulated drag in WebKit leaves a drag open that eats the
  // next click (a real drag in Safari doesn't): spend that click off the slides.
  if (browserName === 'webkit') {
    const first = (await slideEditor(page, 1).boundingBox())!;
    await page.mouse.click(first.x - 30, first.y + first.height / 2);
  }
  await selectSlide(page, 1);
  await addLogo(page);
  const logo = placedLogos(page, 1);
  const other = placedLogos(page, 2);
  await expect(logo).toHaveAttribute('data-selected', '');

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
});

test('a slide holds several logos, and removing a logo file removes it everywhere', async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 2);
  await uploadLogo(page, [fixtures.logo, fixtures.logo2]);
  const brand = await openBrand(page);
  await expect(brand.getByRole('list', { name: 'Brand logos' }).getByRole('listitem')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await addLogo(page, 'posta-logo.svg');
  await addLogo(page, 'posta-logo-2.svg');
  // Both start centered; move the second aside so each can be clicked.
  await commitField(page, selectionPanel(page), 'X', '0');
  await selectSlide(page, 2);
  await addLogo(page, 'posta-logo-2.svg');
  await expect(placedLogos(page, 1)).toHaveCount(2);
  await expect(placedLogos(page, 2)).toHaveCount(1);

  // Two logos selected together move as one.
  await placedLogos(page, 1).first().click();
  await placedLogos(page, 1).last().click({ modifiers: ['Shift'] });
  await expect(selectedLayers(page)).toHaveText(['Logo', 'Logo']);

  const brandKit = await openBrand(page);
  await brandKit.getByRole('button', { name: 'Remove posta-logo-2.svg', exact: true }).click();
  // Removing asks first and names the slides that use it.
  const confirm = brandKit.getByRole('group', { name: 'Remove logo?' });
  await expect(confirm).toContainText('Used on slides 1, 2.');
  await confirm.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(placedLogos(page, 1)).toHaveCount(1);
  await expect(placedLogos(page, 2)).toHaveCount(0);
});

test('a workspace from before 1.3 keeps its one logo, now as a placed logo', async ({ page }) => {
  await openPosta(page);
  await uploadLogo(page, fixtures.logo);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('toolcraft:posta:state:v2') ?? '')).toContain('posta-logo.svg');
  // Rewrite the saved workspace the way 0.2.1.0 stored a logo: the slide's
  // `logo` switch on, with its frame in the layout.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('posta-test-legacy-logo')) return;
    sessionStorage.setItem('posta-test-legacy-logo', '1');
    const key = 'toolcraft:posta:state:v2';
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.state.values['slides.deck'] = { background: '#000000', format: 'carousel', slides: [{ id: 'slide-1', logo: true }] };
    saved.state.values['slides.layout'] = { 'slide-1': { logoFrame: { height: 120, width: 300, x: 100, y: 200 }, media: { x: 0, y: 0 }, texts: [] } };
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await expect(placedLogos(page, 1)).toHaveCount(1);
  await placedLogos(page, 1).click();
  await expect(selectionPanel(page).getByRole('textbox', { exact: true, name: 'X' })).toHaveValue('100');
  await expect(selectionPanel(page).getByRole('textbox', { exact: true, name: 'Width' })).toHaveValue('300');
  // Converted once: the slide's old switch is off, so it never doubles up.
  await expect.poll(async () => JSON.parse(await page.evaluate(() => localStorage.getItem('toolcraft:posta:state:v2') ?? '{}')).state.values['slides.deck'].slides[0].logo).toBe(false);
});
