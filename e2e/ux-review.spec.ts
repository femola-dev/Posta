import { expect, test, type Page } from "@playwright/test";

import {
  addText,
  chooseFormat,
  commitField,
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
} from "./posta-test-helpers";

type Saved = { deck: { slides: { id: string }[] }; layout: Record<string, { texts?: { text: string }[]; vectors?: { id: string; x: number; y: number }[] }>; values: Record<string, unknown> };

/** The saved workspace, once it has been written. */
async function saved(page: Page): Promise<Saved> {
  return page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("toolcraft:posta:state:v2") ?? "{}").state ?? {};
    const values = state.values ?? {};
    return { deck: values["slides.deck"] ?? { slides: [] }, layout: values["slides.layout"] ?? {}, values };
  });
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

test("lowering the slide count asks before deleting slides with content; Reels and Stories name the count", async ({ page }) => {
  await openPosta(page);
  await expect(slidesPanel(page)).toContainText("Reels side by side");
  await chooseFormat(page, "Carousel");
  await expect(slidesPanel(page)).toContainText("Number of slides");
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

test("brand colors are editable in Insert > Brand, and text in a brand color follows them", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await typeText(page, "Brand");
  await page.keyboard.press("Escape");
  const before = await readSlideHash(page, 1);
  const brand = await openBrand(page);
  const colors = brand.locator("[data-posta-brand-colors]");
  await commitField(page, colors, "Light hex", "#FF0000");
  await expect.poll(async () => (await saved(page)).values["colors.light"]).toBe("#FF0000");
  // The text (Light) is redrawn red.
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(before);
  await colors.getByRole("button", { name: "Reset" }).click();
  await expect.poll(async () => (await saved(page)).values["colors.light"]).toBe("#FFFFFF");
  await expect.poll(() => readSlideHash(page, 1)).toBe(before);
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
  await expect(selection).toContainText("Click something on the slide");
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
    return (layout[deck.slides[1]!.id]?.vectors ?? []).map((vector) => vector.x);
  }).toEqual([420, 444, 468]);
});
