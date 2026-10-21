import { expect, test, type Page } from "@playwright/test";

import {
  addText,
  commitField,
  insertVector,
  openPosta,
  selectSlide,
  selectionPanel,
  setGuides,
  setSlideCount,
  slideEditor,
  textBoxes,
  typeIntoEditingBox,
  selectedLayers,
} from "./posta-test-helpers";

type SavedVector = { color: string; id: string; x: number; y: number };

/** The saved layout of slide 1's shapes, once the workspace has been written. */
async function savedVectors(page: Page): Promise<SavedVector[]> {
  return page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("toolcraft:posta:state:v2") ?? "{}");
    const layout = saved.state?.values?.["slides.layout"] ?? {};
    const slide = Object.values(layout)[0] as { vectors?: SavedVector[] } | undefined;
    return slide?.vectors ?? [];
  });
}

const shapes = (page: Page) => page.locator("[data-posta-slide='1'] [data-posta-vector]");

test("shift-click selects several elements, and Selection edits them together", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await commitField(page, selectionPanel(page), "X", "100");
  await insertVector(page, "Shapes", "Ellipse");
  await expect(shapes(page)).toHaveCount(2);

  await shapes(page).first().click();
  await shapes(page).last().click({ modifiers: ["Shift"] });
  const selection = selectionPanel(page);
  await expect(selectedLayers(page)).toHaveCount(2);
  await expect(page.locator("[data-posta-group]")).toBeVisible();
  await expect(shapes(page).first()).toHaveAttribute("data-selected", "");
  await expect(shapes(page).last()).toHaveAttribute("data-selected", "");
  // No single-element resize handle on a group.
  await expect(page.getByLabel("Resize element", { exact: true })).toHaveCount(0);

  // Position & size is the group's box: X moves both, keeping their spacing.
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveValue("100");
  await commitField(page, selection, "X", "0");
  await expect.poll(async () => (await savedVectors(page)).map((vector) => vector.x)).toEqual([0, 320]);

  // One color for both.
  await commitField(page, selection, "Color Picker hex", "#00FF00");
  await expect.poll(async () => (await savedVectors(page)).map((vector) => vector.color.toUpperCase())).toEqual(["#00FF00", "#00FF00"]);

  // Dragging one drags the group.
  const box = (await shapes(page).first().boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + 70, { steps: 6 });
  await page.mouse.up();
  // Both started at y 585 and moved down by the same amount.
  await expect.poll(async () => {
    const [a, b] = await savedVectors(page);
    return a && b ? [a.y === b.y ? "together" : "apart", a.y > 585 ? "moved" : "still"] : [];
  }).toEqual(["together", "moved"]);
  await expect(selectedLayers(page)).toHaveCount(2);

  // Shift-click takes one out again.
  await shapes(page).last().click({ modifiers: ["Shift"] });
  await expect(selectedLayers(page)).toHaveText(["Shape · rectangle"]);

  // Delete removes every selected element.
  await shapes(page).last().click({ modifiers: ["Shift"] });
  await expect(selectedLayers(page)).toHaveCount(2);
  await slideEditor(page, 1).press("Delete");
  await expect(shapes(page)).toHaveCount(0);
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);
});

test("a text box and a shape selected together show both text and color controls", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await addText(page);
  await typeIntoEditingBox(page, "Hello");
  await insertVector(page, "Shapes", "Rectangle");
  await commitField(page, selectionPanel(page), "Y", "0");
  await textBoxes(page).first().click();
  await shapes(page).first().click({ modifiers: ["Shift"] });
  const selection = selectionPanel(page);
  await expect(selectedLayers(page)).toHaveCount(2);
  await expect(selection.getByRole("combobox", { name: "Font" })).toBeVisible();
  await expect(selection.getByRole("textbox", { exact: true, name: "Color Picker hex" })).toBeVisible();
});

test("Center canvas frames the slide being worked on", async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 3);
  // Center the chosen slide; its final size depends on the active format.
  await selectSlide(page, 3);
  await page.getByRole("button", { exact: true, name: "Center canvas" }).click();
  const panel = (await page.locator("[data-toolcraft-controls-panel-shell]").boundingBox())!;
  await expect.poll(async () => {
    const box = (await slideEditor(page, 3).boundingBox())!;
    return Math.abs(box.x + box.width / 2 - (24 + panel.x - 12) / 2);
  }).toBeLessThan(40);
  const slide = (await slideEditor(page, 3).boundingBox())!;
  const viewport = page.viewportSize()!;
  // Fully on screen, left of the panel, centered in the space it leaves.
  expect(slide.x).toBeGreaterThan(0);
  expect(slide.y).toBeGreaterThan(0);
  expect(slide.x + slide.width).toBeLessThan(panel.x);
  expect(slide.y + slide.height).toBeLessThan(viewport.height);
  const freeCenter = (24 + panel.x - 12) / 2;
  expect(Math.abs(slide.x + slide.width / 2 - freeCenter)).toBeLessThan(40);
});
