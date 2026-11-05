import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  addText,
  chooseFormat,
  commitField,
  downloadVideo,
  editTimelineDuration,
  field,
  insertVector,
  openBrand,
  openPosta,
  readSlideHash,
  selectSlide,
  selectionPanel,
  setChoice,
  setGuides,
  setSlideCount,
  slideEditor,
  slidesPanel,
  typeIntoEditingBox,
  selectedLayers,
  readSavedWorkspace,
} from "./posta-test-helpers";

type Saved = { deck: { slides: { id: string }[] }; layout: Record<string, { texts?: { text: string }[]; vectors?: { id: string; x: number; y: number }[] }>; values: Record<string, unknown> };

/** The saved workspace, once it has been written. */
async function saved(page: Page): Promise<Saved> {
  const state = JSON.parse((await readSavedWorkspace(page)) || "{}").state ?? {};
  const values = state.values ?? {};
  return { deck: values["slides.deck"] ?? { slides: [] }, layout: values["slides.layout"] ?? {}, values };
}

/** Each slide's text, in slide order. */
async function slideTexts(page: Page): Promise<string[]> {
  const { deck, layout } = await saved(page);
  return deck.slides.map((slide) => (layout[slide.id]?.texts ?? []).map((box) => box.text).join("|"));
}

const shapes = (page: Page, slide = 1) => page.locator(`[data-posta-slide='${slide}'] [data-posta-vector]`);
const undo = (page: Page) => page.getByRole("button", { exact: true, name: "Undo" }).click();

async function typeText(page: Page, text: string): Promise<void> {
  await addText(page);
  await typeIntoEditingBox(page, text);
  await page.keyboard.press("Escape");
}

test("the slide menu duplicates, inserts and moves slides, labels drag to reorder, and each is one undo step", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setGuides(page, false);
  await setSlideCount(page, 2);
  await selectSlide(page, 1);
  await typeText(page, "One");
  await selectSlide(page, 2);
  await typeText(page, "Two");
  await expect.poll(() => slideTexts(page)).toEqual(["One", "Two"]);

  // Duplicate: a copy right after, with its own text box.
  await page.getByRole("button", { exact: true, name: "Slide 1 options" }).click();
  await page.getByRole("menuitem", { name: "Duplicate slide" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(3);
  await expect.poll(() => slideTexts(page)).toEqual(["One", "One", "Two"]);
  await undo(page);
  await expect(page.locator("[data-posta-slide]")).toHaveCount(2);
  await expect.poll(() => slideTexts(page)).toEqual(["One", "Two"]);

  // Insert a blank slide before slide 2, then move slide 2 (now blank) right.
  await page.getByRole("button", { exact: true, name: "Slide 2 options" }).click();
  await page.getByRole("menuitem", { name: "Insert slide before" }).click();
  await expect.poll(() => slideTexts(page)).toEqual(["One", "", "Two"]);
  await page.getByRole("button", { exact: true, name: "Slide 2 options" }).click();
  await page.getByRole("menuitem", { name: "Move slide right" }).click();
  await expect.poll(() => slideTexts(page)).toEqual(["One", "Two", ""]);
  await undo(page);
  await expect.poll(() => slideTexts(page)).toEqual(["One", "", "Two"]);

  // Drag slide 1's label past slide 3: it becomes the last slide.
  const label = page.getByRole("button", { exact: true, name: "Select slide 1" });
  const from = (await label.boundingBox())!;
  const third = (await slideEditor(page, 3).boundingBox())!;
  await page.mouse.move(from.x + 5, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + from.height / 2, { steps: 4 });
  await page.mouse.move(third.x + 10, from.y + from.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => slideTexts(page)).toEqual(["", "Two", "One"]);
  await undo(page);
  await expect.poll(() => slideTexts(page)).toEqual(["One", "", "Two"]);
});

test("lowering the slide count asks before deleting slides with content; the count reads No. of Slides in every format", async ({ page }) => {
  await openPosta(page);
  await expect(slidesPanel(page)).toContainText("No. of Slides");
  // Where the − key sits across the panel, and its size (the panel may scroll).
  const stepper = async () => {
    const { height, width, x } = (await slidesPanel(page).getByRole("button", { exact: true, name: "Fewer slides" }).boundingBox())!;
    return { height, width, x };
  };
  const reel = await stepper();
  await chooseFormat(page, "Carousel");
  await expect(slidesPanel(page)).toContainText("No. of Slides");
  // The stepper doesn't move or resize with the format.
  expect(await stepper()).toEqual(reel);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  await selectSlide(page, 3);
  await typeText(page, "Keep me");
  const count = slidesPanel(page).getByRole("textbox", { exact: true, name: "Number of slides" });
  await count.fill("1");
  await count.press("Enter");
  const warning = page.locator("[data-posta-count-warning]");
  await expect(warning).toContainText("Slide 3 has content");
  await warning.getByRole("button", { name: "Keep them" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(3);
  await count.fill("1");
  await count.press("Enter");
  await page.locator("[data-posta-count-warning]").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(1);
  await undo(page);
  await expect(page.locator("[data-posta-slide]")).toHaveCount(3);
  await expect.poll(() => slideTexts(page)).toEqual(["", "", "Keep me"]);
});

test("layers: arrange buttons and Cmd+[ / Cmd+], hide and lock, and Alt-click picks the element underneath", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await insertVector(page, "Shapes", "Ellipse");
  // Both start centered, the ellipse on top.
  const rectangle = shapes(page).first();
  const ellipse = shapes(page).last();
  await expect(ellipse).toHaveCSS("z-index", "2");
  await expect(selectedLayers(page)).toHaveText(["Shape · ellipse"]);

  // Cmd+Shift+[ sends the selected ellipse to the back; Cmd+Shift+] undoes it.
  await ellipse.click();
  await page.keyboard.press("ControlOrMeta+Shift+BracketLeft");
  await expect(ellipse).toHaveCSS("z-index", "1");
  await page.keyboard.press("ControlOrMeta+Shift+BracketRight");
  await expect(ellipse).toHaveCSS("z-index", "2");
  await ellipse.click();
  await page.keyboard.press("ControlOrMeta+BracketLeft");
  await expect(ellipse).toHaveCSS("z-index", "1");

  // Alt-click on the shapes' overlap picks the one underneath, then cycles.
  const box = (await rectangle.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(selectedLayers(page)).toHaveText(["Shape · rectangle"]);
  await page.keyboard.down("Alt");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.up("Alt");
  await expect(selectedLayers(page)).toHaveText(["Shape · ellipse"]);

  // Layers: hide the rectangle (it leaves the slide and the export), lock the ellipse.
  const layers = page.locator("[data-posta-layers]");
  await expect(layers.getByRole("listitem")).toHaveCount(2);
  const before = await readSlideHash(page, 1);
  await layers.getByRole("button", { name: "Hide Shape · rectangle" }).click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(before);
  await expect(shapes(page)).toHaveCount(1);
  await layers.getByRole("button", { name: "Lock Shape · ellipse" }).click();
  // Locked: not on the canvas to pick; the list still selects it.
  await page.keyboard.press("Escape");
  await expect(shapes(page)).toHaveCount(0);
  await layers.getByRole("button", { name: "Shape · ellipse", exact: true }).click();
  await expect(selectedLayers(page)).toHaveText(["Shape · ellipse"]);
  await layers.getByRole("button", { name: "Show Shape · rectangle" }).click();
  await layers.getByRole("button", { name: "Unlock Shape · ellipse" }).click();
  await expect(shapes(page)).toHaveCount(2);
});

test("every element resizes from any side: the dragged edge moves, the opposite one stays", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const rectangle = shapes(page).first();
  const selection = selectionPanel(page);
  const value = async (name: string) => Number(await selection.getByRole("textbox", { exact: true, name }).inputValue());
  const [x, width, y, height] = [await value("X"), await value("Width"), await value("Y"), await value("Height")];
  // Each side shows a resize cursor.
  await expect(rectangle.locator("[data-edge='w']")).toHaveCSS("cursor", "ew-resize");
  await expect(rectangle.locator("[data-edge='n']")).toHaveCSS("cursor", "ns-resize");
  await expect(rectangle.locator("[data-edge='sw']")).toHaveCSS("cursor", "nesw-resize");
  // The left edge, dragged out: the right edge stays put.
  const left = (await rectangle.locator("[data-edge='w']").boundingBox())!;
  await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2);
  await page.mouse.down();
  await page.mouse.move(left.x + left.width / 2 - 40, left.y + left.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => value("X")).toBeLessThan(x);
  expect(await value("X") + await value("Width")).toBe(x + width);
  expect(await value("Height")).toBe(height);
  // The top edge, dragged down: the bottom edge stays put.
  const top = (await rectangle.locator("[data-edge='n']").boundingBox())!;
  await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2);
  await page.mouse.down();
  await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => value("Y")).toBeGreaterThan(y);
  expect(await value("Y") + await value("Height")).toBe(y + height);
});

test("Brand contains logos and fonts without a separate color section", async ({ page }) => {
  await openPosta(page);
  const brand = await openBrand(page);
  await expect(brand.locator('[data-posta-brand-colors]')).toHaveCount(0);
  await expect(brand.getByText('Colors', { exact: true })).toHaveCount(0);
  await expect(brand.getByRole('button', { name: 'Upload Logo', exact: true })).toBeVisible();
  await expect(brand.getByText('Fonts', { exact: true })).toBeVisible();
});

test("dragging snaps to the slide edges with guides, Cmd drags freely, and arrows nudge 1 px or 10 px", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const selection = selectionPanel(page);
  const x = selection.getByRole("textbox", { exact: true, name: "X" });
  await expect(x).toHaveValue("420");
  const slide = (await slideEditor(page, 1).boundingBox())!;
  const scale = slide.width / 1080;
  /** Drags the rectangle so its X would be `toX`; returns the release. */
  const drag = async (toX: number, modifiers: ("ControlOrMeta")[] = []) => {
    const fromX = Number(await x.inputValue());
    const box = (await shapes(page).first().boundingBox())!;
    const startX = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    for (const key of modifiers) await page.keyboard.down(key);
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX + 10, y, { steps: 2 });
    await page.mouse.move(startX + (toX - fromX) * scale, y, { steps: 6 });
    return async () => {
      await page.mouse.up();
      for (const key of modifiers) await page.keyboard.up(key);
    };
  };
  // Within a few pixels of the left edge, it snaps to 0 and a guide shows.
  let release = await drag(4);
  await expect(page.locator("[data-posta-snap-guides]")).toBeVisible();
  await release();
  await expect(x).toHaveValue("0");
  await expect(page.locator("[data-posta-snap-guides]")).toHaveCount(0);

  // With Cmd held it lands where it was dropped.
  release = await drag(300, ["ControlOrMeta"]);
  await release();
  expect(Math.abs(Number(await x.inputValue()) - 300)).toBeLessThanOrEqual(Math.ceil(2 / scale));

  // Arrow keys: 1 px, Shift 10 px, even over the pixel grid background.
  await setChoice(page, "canvas.workspaceBackground", "Pixel grid");
  await commitField(page, selection, "X", "100");
  await shapes(page).first().click();
  await page.keyboard.press("ArrowRight");
  await expect(x).toHaveValue("101");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(x).toHaveValue("111");

  // Snapping can be switched off in Slides.
  await field(page, "editor.snap").getByRole("switch").setChecked(false);
  await commitField(page, selection, "X", "100");
  release = await drag(4);
  await expect(page.locator("[data-posta-snap-guides]")).toHaveCount(0);
  await release();
  expect(Number(await x.inputValue())).not.toBe(0);
});

test("copy, paste, duplicate, Escape, Cmd+A and a selection box work on the canvas", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Carousel");
  await setGuides(page, false);
  await setSlideCount(page, 2);
  await selectSlide(page, 1);
  await insertVector(page, "Shapes", "Rectangle");
  await shapes(page).first().click();
  const selection = selectionPanel(page);

  await page.keyboard.press("ControlOrMeta+C");
  await page.keyboard.press("ControlOrMeta+V");
  await expect(shapes(page)).toHaveCount(2);
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveValue("444");
  await page.keyboard.press("ControlOrMeta+D");
  await expect(shapes(page)).toHaveCount(3);
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveValue("468");

  await page.keyboard.press("Escape");
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+A");
  await expect(selectedLayers(page)).toHaveCount(3);
  await page.keyboard.press("Escape");

  // A box dragged over empty space selects what it touches.
  const slide = (await slideEditor(page, 1).boundingBox())!;
  await page.mouse.move(slide.x + 4, slide.y + 4);
  await page.mouse.down();
  await page.mouse.move(slide.x + slide.width - 4, slide.y + slide.height / 2, { steps: 8 });
  await expect(page.locator("[data-posta-marquee]")).toBeVisible();
  await page.mouse.up();
  await expect(selectedLayers(page)).toHaveCount(3);

  // Paste onto another slide: same place, no shift.
  await page.keyboard.press("ControlOrMeta+C");
  await selectSlide(page, 2);
  await page.keyboard.press("ControlOrMeta+V");
  await expect(shapes(page, 2)).toHaveCount(3);
  await expect.poll(async () => {
    const { deck, layout } = await saved(page);
    // Slide 2 may not be saved yet; keep polling instead of throwing.
    const second = deck.slides[1]?.id;
    return second ? (layout[second]?.vectors ?? []).map((vector) => vector.x) : [];
  }).toEqual([420, 444, 468]);
});

test("a click on empty workspace outside the slides deselects; a drag there doesn't", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await shapes(page).first().click();
  await expect(shapes(page).first()).toHaveAttribute("data-selected", "");
  const slide = (await slideEditor(page, 1).boundingBox())!;
  // Empty workspace left of the slide.
  const outside = { x: Math.max(40, slide.x - 60), y: slide.y + slide.height / 2 };
  // Dragging there (a pan or a miss) keeps the selection.
  await page.mouse.move(outside.x, outside.y);
  await page.mouse.down();
  await page.mouse.move(outside.x + 30, outside.y + 10, { steps: 3 });
  await page.mouse.up();
  await expect(shapes(page).first()).toHaveAttribute("data-selected", "");
  await page.mouse.click(outside.x, outside.y);
  await expect(shapes(page).first()).not.toHaveAttribute("data-selected", "");
  // Only the slide is selected now: Layers goes with the element.
  await expect(page.locator("[data-posta-layers]")).toHaveCount(0);
});

test("Layers shows beside the panel while an element is selected, level with Selection", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  const layers = page.locator("[data-posta-layers]");
  await expect(layers).toHaveCount(0);
  await insertVector(page, "Shapes", "Rectangle");
  await expect(layers).toContainText("Layers · slide 1");
  await expect(layers).toContainText("Shape · rectangle");
  // Not in the panel any more: nothing to scroll to.
  await expect(selectionPanel(page).locator("[data-posta-layer]")).toHaveCount(0);
  // 12 px left of the panel, its top level with the Selection section's
  // (polled: it scales in, and follows the panel's scroll to Selection).
  const place = async () => page.evaluate(() => {
    const panel = document.querySelector('[data-panel-id="properties"]')!.getBoundingClientRect();
    const section = document.querySelector('[data-toolcraft-controls-section-anchor="toolcraft-controls-section-selection"]')!.getBoundingClientRect();
    const popover = document.querySelector("[data-posta-layers]")!.getBoundingClientRect();
    // Within a pixel: the section can sit at a fractional height.
    return [Math.round(panel.left - popover.right), Math.abs(popover.top - section.top) <= 1];
  });
  await expect.poll(place).toEqual([12, true]);
  // Focus stays where it was, so the canvas keeps its keys.
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[data-posta-layers]")))).toBe(false);
  // Another element keeps it open; picking a row there selects that element.
  await addText(page);
  await expect(layers.getByRole("listitem")).toHaveCount(2);
  await layers.getByRole("button", { name: "Shape · rectangle", exact: true }).click();
  await expect(selectedLayers(page)).toHaveText(["Shape · rectangle"]);
  await expect(layers).toBeVisible();
  // Selecting the whole slide (Escape) puts it away.
  await page.locator("body").press("Escape");
  await expect(layers).toHaveCount(0);
});

test("Layers shows only while an element is selected", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 2);
  await selectSlide(page, 2);
  await insertVector(page, "Shapes", "Rectangle");
  const layers = page.locator("[data-posta-layers]");
  await expect(layers).toContainText("Layers · slide 2");
  // Whole slides selected: no element, no Layers.
  await page.getByRole("button", { exact: true, name: "Select slide 1" }).click();
  await expect(layers).toHaveCount(0);
  await page.getByRole("button", { exact: true, name: "Select slide 2" }).click({ modifiers: ["Shift"] });
  await expect(layers).toHaveCount(0);
  await selectSlide(page, 1);
  await insertVector(page, "Shapes", "Rectangle");
  await expect(layers).toContainText("Layers · slide 1");
});

test("Shift-click selects several layers, which duplicate, move and delete together", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await insertVector(page, "Shapes", "Ellipse");
  await insertVector(page, "Shapes", "Triangle");
  const layers = page.locator("[data-posta-layers]");
  const names = () => layers.locator("[data-posta-layer-name]").allInnerTexts();
  await expect.poll(names).toEqual(["Shape · triangle", "Shape · ellipse", "Shape · rectangle"]);
  // Shift-click adds a row, Cmd/Ctrl-click too; Shift-click again takes it out.
  await layers.getByRole("button", { name: "Shape · ellipse", exact: true }).click();
  await layers.getByRole("button", { name: "Shape · triangle", exact: true }).click({ modifiers: ["ControlOrMeta"] });
  await layers.getByRole("button", { name: "Shape · triangle", exact: true }).click({ modifiers: ["Shift"] });
  await layers.getByRole("button", { name: "Shape · rectangle", exact: true }).click({ modifiers: ["Shift"] });
  await expect(selectedLayers(page)).toHaveText(["Shape · ellipse", "Shape · rectangle"]);
  // The canvas selects them too.
  await expect(shapes(page).and(page.locator("[data-selected]"))).toHaveCount(2);
  // Already at the back: Send backward has nothing to do. Forward moves them together.
  await expect(layers.getByRole("button", { name: "Send backward 2 layers" })).toBeDisabled();
  await layers.getByRole("button", { name: "Bring forward 2 layers" }).click();
  await expect.poll(names).toEqual(["Shape · ellipse", "Shape · rectangle", "Shape · triangle"]);
  // Duplicate copies both and selects the copies.
  await layers.getByRole("button", { name: "Duplicate 2 layers" }).click();
  await expect(shapes(page)).toHaveCount(5);
  await expect(selectedLayers(page)).toHaveCount(2);
  // The canvas's keys work from the list: Shift+Cmd+[ sends the copies (at
  // the front) to the back, Delete removes them.
  await expect.poll(names).toEqual(["Shape · ellipse", "Shape · rectangle", "Shape · ellipse", "Shape · rectangle", "Shape · triangle"]);
  await selectedLayers(page).first().focus();
  await page.keyboard.press("ControlOrMeta+Shift+BracketLeft");
  await expect(layers.locator("[data-posta-layer]").nth(3).locator("[data-posta-layer-name]")).toHaveAttribute("aria-pressed", "true");
  await expect(layers.locator("[data-posta-layer]").nth(4).locator("[data-posta-layer-name]")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Delete");
  await expect(shapes(page)).toHaveCount(3);
  await expect(layers).toHaveCount(0);
  // Each was one undo step: Undo brings the two copies back.
  await undo(page);
  await expect(shapes(page)).toHaveCount(5);
});

test("a click anywhere on the panel header collapses and expands the panel; a drag moves it", async ({ page }) => {
  await openPosta(page);
  const header = page.locator('[data-slot="properties-panel-header"]');
  const content = page.locator('[data-slot="toolcraft-panel-content"]');
  await header.getByText("Posta", { exact: true }).click();
  await expect(content).toHaveCount(0);
  await header.click({ position: { x: 150, y: 18 } });
  await expect(content).toHaveCount(1);
  // The chevron still toggles it once (its click doesn't toggle twice).
  await page.getByRole("button", { name: "Collapse controls" }).click();
  await expect(content).toHaveCount(0);
  await page.getByRole("button", { name: "Expand controls" }).click();
  await expect(content).toHaveCount(1);
  const panel = page.locator('[data-panel-id="properties"]');
  const before = (await panel.boundingBox())!;
  const box = (await header.boundingBox())!;
  // A hand-paced drag: WebKit can miss the start of an instant one.
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(100);
  for (let step = 1; step <= 12; step += 1) {
    await page.mouse.move(box.x + 60 - (260 * step) / 12, box.y + box.height / 2 + (100 * step) / 12);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await expect.poll(async () => (await panel.boundingBox())!.x).not.toBe(before.x);
  // A drag doesn't collapse it.
  await expect(content).toHaveCount(1);
});

test("dragging a row in Layers up brings that element forward, down sends it back", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await insertVector(page, "Shapes", "Ellipse");
  await insertVector(page, "Shapes", "Triangle");
  const layers = page.locator("[data-posta-layers]");
  const rows = layers.locator("[data-posta-layer]");
  const names = () => rows.locator("[data-posta-layer-name]").allInnerTexts();
  // Front first.
  await expect.poll(names).toEqual(["Shape · triangle", "Shape · ellipse", "Shape · rectangle"]);
  const drag = async (from: number, rowsBy: number) => {
    // Once Layers has settled beside the Selection section.
    await page.waitForTimeout(800);
    const grip = rows.nth(from).locator("span[title^='Drag']");
    const box = (await grip.boundingBox())!;
    const height = (await rows.nth(from).boundingBox())!.height;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 6 * Math.sign(rowsBy), { steps: 2 });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + rowsBy * height, { steps: 6 });
    await page.mouse.up();
  };
  // The rectangle (bottom) dragged up two rows comes to the front.
  await drag(2, -2);
  await expect.poll(names).toEqual(["Shape · rectangle", "Shape · triangle", "Shape · ellipse"]);
  const rectangle = page.locator("[data-posta-slide='1'] [data-posta-vector][aria-label='Shape: rectangle']");
  await expect(rectangle).toHaveCSS("z-index", "3");
  // Dragged down one row, it goes back behind the triangle; one undo each.
  await drag(0, 1);
  await expect.poll(names).toEqual(["Shape · triangle", "Shape · rectangle", "Shape · ellipse"]);
  await undo(page);
  await expect.poll(names).toEqual(["Shape · rectangle", "Shape · triangle", "Shape · ellipse"]);
  // Alt+Arrow from the keyboard.
  await rows.nth(0).locator("[data-posta-layer-name]").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(names).toEqual(["Shape · triangle", "Shape · rectangle", "Shape · ellipse"]);
});

test("a shape resizes from every side and corner, each with its resize cursor", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await field(page, "editor.snap").getByRole("switch").setChecked(false);
  await insertVector(page, "Shapes", "Rectangle");
  const shape = shapes(page).first();
  const selection = selectionPanel(page);
  const value = (name: string) => selection.getByRole("textbox", { exact: true, name });
  await expect(value("Width")).toHaveValue("240");
  const cursors = await shape.locator("[data-edge]").evaluateAll((edges) => edges.map((edge) => `${(edge as HTMLElement).dataset.edge}:${getComputedStyle(edge).cursor}`));
  expect(cursors).toEqual(expect.arrayContaining(["n:ns-resize", "s:ns-resize", "e:ew-resize", "w:ew-resize", "nw:nwse-resize", "ne:nesw-resize"]));
  const scale = (await slideEditor(page, 1).boundingBox())!.width / 1080;
  const dragEdge = async (edge: string, dx: number, dy: number) => {
    const box = (await shape.locator(`[data-edge='${edge}']`).boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx * scale / 2, y + dy * scale / 2, { steps: 2 });
    await page.mouse.move(x + dx * scale, y + dy * scale, { steps: 4 });
    await page.mouse.up();
  };
  const near = async (name: string, expected: number) =>
    expect.poll(async () => Math.abs(Number(await value(name).inputValue()) - expected)).toBeLessThanOrEqual(Math.ceil(2 / scale));
  // Left side out by 100: wider, and it moves left; the right edge stays.
  await dragEdge("w", -100, 0);
  await near("Width", 340);
  await near("X", 320);
  // Top side up by 60: taller, and it moves up.
  await dragEdge("n", 0, -60);
  await near("Height", 240);
  // Bottom side down by 40.
  await dragEdge("s", 0, 40);
  await near("Height", 280);
});

/** An MP4's video size, from its track header (tkhd); null for other files. */
function mp4Size(bytes: Buffer): { height: number; width: number } | null {
  const at = bytes.indexOf("tkhd", 0, "latin1");
  if (at < 0) return null;
  const version = bytes[at + 4];
  // version 0: 4 + 4 + 4 + 4 + 4 + 8 + 2 + 2 + 2 + 2 + 36 bytes before width; version 1: 8 + 8 + 4 + 4 + 8 + ...
  const start = at + 4 + 4 + (version === 1 ? 32 : 20) + 8 + 8 + 36;
  return { height: bytes.readUInt32BE(start + 4) >>> 16, width: bytes.readUInt32BE(start) >>> 16 };
}

test("MP4 export: slide size is the Reel's own 1080 × 1920, and 4K turns with it to 2160 × 3840", async ({ page }) => {
  test.setTimeout(120_000);
  await openPosta(page);
  await setGuides(page, false);
  await editTimelineDuration(page, 1);
  await page.getByRole("combobox", { name: "Export format" }).click();
  await page.getByRole("option", { exact: true, name: "Video" }).click();
  const sizeOf = async () => {
    const video = await downloadVideo(page);
    return { name: video.suggestedFilename(), size: mp4Size(readFileSync((await video.path())!)) };
  };
  let result = await sizeOf();
  test.skip(!result.name.endsWith(".mp4"), "this browser exports WebM");
  expect(result.size).toEqual({ height: 1920, width: 1080 });
  await setChoice(page, "export.video.resolution", "4K");
  result = await sizeOf();
  expect(result.size).toEqual({ height: 3840, width: 2160 });
});
