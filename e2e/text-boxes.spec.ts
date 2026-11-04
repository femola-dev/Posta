import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  addText,
  commitField,
  downloadImage,
  fixtures,
  movement,
  nextSettledCanvasHash,
  openPosta,
  setGuides,
  setItemNumber,
  settledCanvasHash,
  textBoxes,
  typeIntoEditingBox,
  typography,
  uploadFont,
  uploadSlide,
  waitForCanvasContent,
  reloadPosta,
  revealSlide,
  selectSlide,
  setSlideCount,
} from "./posta-test-helpers";

const ttfFont = existsSync(fixtures.fontTtf) ? fixtures.fontTtf : null;

async function slideWithText(page: Page, text: string) {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.photo);
  await waitForCanvasContent(page);
  await uploadFont(page, fixtures.fontVariable);
  // A finished font upload lands on the slide as a text box being edited.
  await expect(textBoxes(page)).toHaveCount(1);
  await typeIntoEditingBox(page, text);
}

test("uploading a font drops an editable text box onto the slide", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.photo);
  await waitForCanvasContent(page);
  const empty = await settledCanvasHash(page);
  // Text controls appear only once a text box is selected.
  await expect(typography(page).getByRole("combobox", { name: "Font" })).toHaveCount(0);

  await uploadFont(page, fixtures.fontVariable);
  await expect(textBoxes(page)).toHaveCount(1);
  await typeIntoEditingBox(page, "Golden hour");
  const withText = await nextSettledCanvasHash(page, empty);
  expect(withText).not.toBe(empty);

  // The box is selected: Selection shows its position and font, Layers its name.
  await expect(typography(page).getByRole("combobox", { name: "Font" })).toContainText("inter");
  await expect(page.locator("[data-posta-layers]")).toContainText("Text · Golden hour");
  await expect(movement(page).getByRole("textbox", { exact: true, name: "X" })).toBeVisible();

  // Undo removes the typing, then the box itself.
  await page.keyboard.press("ControlOrMeta+Z");
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(textBoxes(page)).toHaveCount(0);
});

test("text boxes drag on the canvas and snap with Position & size", async ({ page }) => {
  await slideWithText(page, "Drag me");
  const x = movement(page).getByRole("textbox", { exact: true, name: "X" });
  const y = movement(page).getByRole("textbox", { exact: true, name: "Y" });
  const startX = Number(await x.inputValue());
  const startY = Number(await y.inputValue());

  const box = (await textBoxes(page).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await x.inputValue())).toBeGreaterThan(startX);
  await expect.poll(async () => Number(await y.inputValue())).toBeGreaterThan(startY);

  // One undo step reverts the whole drag.
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(x).toHaveValue(String(startX));

  await commitField(page, movement(page), "Width", "400");
  await movement(page).getByRole("button", { name: "Bottom Right" }).click();
  await expect(x).toHaveValue(String(1080 - 72 - 400));
  await expect(movement(page).getByRole("button", { name: "Bottom Right" })).toHaveAttribute("aria-pressed", "true");

  // Arrow keys nudge the selected box.
  await textBoxes(page).first().click();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(x).toHaveValue(String(1080 - 72 - 400 - 10));
  await expect(movement(page).getByRole("button", { name: "Bottom Right" })).toHaveAttribute("aria-pressed", "false");
});

test("text and color edits restyle the selected text box", async ({ page }) => {
  await slideWithText(page, "Style me please");
  const panel = typography(page);
  let hash = await settledCanvasHash(page);

  await commitField(page, panel, "Font size", "120");
  hash = await nextSettledCanvasHash(page, hash);
  await panel.getByRole("button", { name: "Font size presets" }).click();
  await page.getByRole("menuitem", { exact: true, name: "48" }).click();
  await expect(panel.getByRole("textbox", { name: "Font size" })).toHaveValue("48");
  hash = await nextSettledCanvasHash(page, hash);

  await panel.getByRole("combobox", { name: "Weight" }).click();
  await page.getByRole("option", { exact: true, name: "Black" }).click();
  hash = await nextSettledCanvasHash(page, hash);

  await commitField(page, panel, "Line height", "200%");
  await expect(panel.getByRole("textbox", { name: "Line height" })).toHaveValue("200%");
  await commitField(page, panel, "Letter spacing", "10");
  await expect(panel.getByRole("textbox", { name: "Letter spacing" })).toHaveValue("10%");
  await nextSettledCanvasHash(page, hash);
  // Restyling refits the box to its text; give it room to align within.
  await commitField(page, movement(page), "Width", "900");
  await commitField(page, movement(page), "Height", "600");
  hash = await settledCanvasHash(page);

  await panel.getByRole("button", { exact: true, name: "Align right" }).click();
  hash = await nextSettledCanvasHash(page, hash);
  await panel.getByRole("button", { exact: true, name: "Align bottom" }).click();
  hash = await nextSettledCanvasHash(page, hash);
  await commitField(page, panel, "Color hex", "#FF5A36");
  await nextSettledCanvasHash(page, hash);

  // Edits survive a reload.
  await reloadPosta(page);
  await textBoxes(page).first().click();
  await expect(typography(page).getByRole("textbox", { name: "Font size" })).toHaveValue("48");
  await expect(typography(page).getByRole("button", { exact: true, name: "Align right" })).toHaveAttribute("aria-pressed", "true");
});

test("a static font file is named from its own tables", async ({ page }) => {
  test.skip(!ttfFont, "needs a system TTF");
  await openPosta(page);
  await uploadSlide(page, 1, fixtures.photo);
  await uploadFont(page, ttfFont!);
  await expect(textBoxes(page)).toHaveCount(1);
  await typeIntoEditingBox(page, "Arial");
  await expect(typography(page).getByRole("combobox", { name: "Font" })).toContainText("Arial");
  await expect(typography(page).getByRole("combobox", { name: "Weight" })).toContainText("Bold Italic");
});

test("Insert > Text adds a text box in the last style; Delete and the Delete button remove it", async ({ page }) => {
  await slideWithText(page, "First");
  // Clicking an empty corner selects the slide: Selection shows the slide.
  const canvas = (await page.locator("[data-posta-editor]").boundingBox())!;
  await page.mouse.click(canvas.x + 20, canvas.y + 20);
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);
  await expect(typography(page).getByRole("combobox", { name: "Font" })).toBeDisabled();
  await addText(page);
  await expect(textBoxes(page)).toHaveCount(2);
  await typeIntoEditingBox(page, "Second");
  // The new box reuses the uploaded font.
  await expect(typography(page).getByRole("combobox", { name: "Font" })).toContainText("inter");
  await page.keyboard.press("Delete");
  await expect(textBoxes(page)).toHaveCount(1);
  await textBoxes(page).first().click();
  await page.keyboard.press("Delete");
  await expect(textBoxes(page)).toHaveCount(0);
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);
});

test("a media frame moves with Position & size and by dragging", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await uploadSlide(page, 1, fixtures.photo);
  await waitForCanvasContent(page);
  await setItemNumber(page, "Zoom", 200);
  let hash = await settledCanvasHash(page);
  const canvas = (await page.locator("[data-posta-editor]").boundingBox())!;
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await commitField(page, movement(page), "X", "120");
  hash = await nextSettledCanvasHash(page, hash);
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width / 2 - 80, canvas.y + canvas.height / 2 - 80, { steps: 6 });
  await page.mouse.up();
  await nextSettledCanvasHash(page, hash);
  await expect(movement(page).getByRole("textbox", { name: "X", exact: true })).not.toHaveValue("120");
});

test("export includes the text box", async ({ page }) => {
  await slideWithText(page, "EXPORTED");
  const download = await downloadImage(page);
  const path = await download.path();
  expect(path).toBeTruthy();
  // Decode the export and look for the text's light pixels over the dark middle band.
  const lightPixels = await page.evaluate(async (url) => {
    const blob = await (await fetch(url)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const band = ctx.getImageData(0, Math.round(bitmap.height * 0.45), bitmap.width, Math.round(bitmap.height * 0.1)).data;
    let light = 0;
    for (let i = 0; i < band.length; i += 4) if (band[i]! > 240 && band[i + 1]! > 240 && band[i + 2]! > 240) light += 1;
    return light;
  }, `data:image/png;base64,${(await import("node:fs")).readFileSync(path!).toString("base64")}`);
  expect(lightPixels).toBeGreaterThan(500);
});

test("text box edges show resize cursors, drag to resize, and double-click to hug the text", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await addText(page);
  await typeIntoEditingBox(page, "Hug me");
  const box = textBoxes(page).first();
  await box.click();
  const panel = movement(page);
  await commitField(page, panel, "Width", "900");
  await commitField(page, panel, "Height", "600");
  const edge = (name: string) => box.locator(`[data-edge="${name}"]`);
  // Each side and corner has its own resize cursor.
  const cursors = await Promise.all(["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((name) => edge(name).evaluate((node) => getComputedStyle(node).cursor)));
  expect(cursors).toEqual(["ns-resize", "ns-resize", "ew-resize", "ew-resize", "nesw-resize", "nwse-resize", "nwse-resize", "nesw-resize"]);
  // Hovering the right edge shows the resize cursor.
  const right = (await edge("e").boundingBox())!;
  const hit = await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, { x: right.x + right.width / 2, y: right.y + right.height / 2 });
  expect(hit).toBe("ew-resize");

  // Double-click the bottom edge: auto height (the width stays).
  await edge("s").dblclick();
  await expect(panel.getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("900");
  const fittedHeight = Number(await panel.getByRole("textbox", { exact: true, name: "Height" }).inputValue());
  expect(fittedHeight).toBeLessThan(200);
  // Double-click the right edge: the box hugs the text.
  await edge("e").dblclick();
  const hugWidth = Number(await panel.getByRole("textbox", { exact: true, name: "Width" }).inputValue());
  expect(hugWidth).toBeLessThan(400);
  expect(hugWidth).toBeGreaterThan(50);
  // Neither double-click started typing.
  await expect(box).not.toHaveAttribute("data-editing", "");

  // Drag the left edge: the right edge stays put.
  const x = Number(await panel.getByRole("textbox", { exact: true, name: "X" }).inputValue());
  const left = (await edge("w").boundingBox())!;
  await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2);
  await page.mouse.down();
  await page.mouse.move(left.x + left.width / 2 - 40, left.y + left.height / 2, { steps: 5 });
  await page.mouse.up();
  const nextX = Number(await panel.getByRole("textbox", { exact: true, name: "X" }).inputValue());
  const nextWidth = Number(await panel.getByRole("textbox", { exact: true, name: "Width" }).inputValue());
  expect(nextX).toBeLessThan(x);
  expect(Math.abs(nextX + nextWidth - (x + hugWidth))).toBeLessThanOrEqual(1);
});

test("dragging a text box redraws only its own slide", async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 3);
  // Every slide has its own layout entry (an empty slide has none to share).
  for (const number of [3, 2, 1]) {
    await selectSlide(page, number);
    await addText(page);
    await typeIntoEditingBox(page, `Slide ${number}`);
  }
  await revealSlide(page, 1);
  // Count full redraws (each starts with clearRect) per slide canvas.
  await page.evaluate(() => {
    const draws: Record<string, number> = ((window as unknown as { slideDraws: Record<string, number> }).slideDraws = {});
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof clear>) {
      const slide = this.canvas.closest("[data-posta-slide]")?.getAttribute("data-posta-slide");
      if (slide) draws[slide] = (draws[slide] ?? 0) + 1;
      return clear.apply(this, args);
    };
  });
  const box = (await textBoxes(page).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as unknown as { slideDraws: Record<string, number> }).slideDraws["1"] ?? 0)).toBeGreaterThan(0);
  const draws = await page.evaluate(() => (window as unknown as { slideDraws: Record<string, number> }).slideDraws);
  expect({ slide2: draws["2"] ?? 0, slide3: draws["3"] ?? 0 }).toEqual({ slide2: 0, slide3: 0 });
});
