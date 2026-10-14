import { expect, test } from "@playwright/test";

import {
  chooseFormat,
  fixtures,
  insertPanel,
  openPosta,
  readSlideHash,
  selectionPanel,
  setGuides,
  setSlideCount,
  settledCanvasHash,
  slideEditor,
} from "./posta-test-helpers";

const sectionTitles = (page: import("@playwright/test").Page) =>
  page.locator("[data-toolcraft-controls-panel-shell] [data-slot=control-section-header]").allInnerTexts();

test("the panel reads Slides, Insert, Selection, Brand, with runtime settings last", async ({ page }) => {
  await openPosta(page);
  const titles = (await sectionTitles(page)).map((title) => title.trim().toUpperCase());
  const at = (title: string) => titles.findIndex((entry) => entry.startsWith(title));
  expect(at("SLIDES")).toBe(0);
  expect(at("INSERT")).toBe(1);
  expect(at("SELECTION")).toBe(2);
  expect(at("BRAND")).toBe(3);
  expect(at("SETTINGS")).toBeGreaterThan(3);
  for (const old of ["MOVEMENT", "SHAPES & ICONS", "COLOR", "MEDIA", "TYPOGRAPHY", "LOGO FILE"]) expect(at(old)).toBe(-1);
  // Posta sections have no header Reset: it would wipe every slide.
  for (const title of ["Slides", "Insert", "Selection", "Brand"]) {
    await expect(page.getByRole("button", { exact: true, name: `Reset ${title} section` })).toHaveCount(0);
  }
  // Format is on screen without scrolling the panel.
  const format = page.locator("[data-posta-slides]").getByRole("radio", { exact: true, name: "Reel" })
    .or(page.locator("[data-posta-slides]").getByRole("button", { exact: true, name: "Reel" }));
  const box = (await format.first().boundingBox())!;
  expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height / 2);
});

test("format and slide-count changes fit every slide on screen, clear of the panel", async ({ page }) => {
  await openPosta(page);
  await chooseFormat(page, "Reel");
  await setSlideCount(page, 3);
  const panel = (await page.locator("[data-toolcraft-controls-panel-shell]").boundingBox())!;
  const viewport = page.viewportSize()!;
  for (const n of [1, 2, 3]) {
    const slide = (await slideEditor(page, n).boundingBox())!;
    expect(slide.x).toBeGreaterThan(20);
    expect(slide.y).toBeGreaterThan(20);
    expect(slide.x + slide.width).toBeLessThan(panel.x);
    expect(slide.y + slide.height).toBeLessThan(viewport.height);
  }
});

test("Selection follows what is selected: one Position & size, one Color, a Delete button", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  const selection = selectionPanel(page);
  // Nothing selected: the slide's own settings.
  await expect(selection).toContainText("Slide 1");
  await expect(selection.getByRole("textbox", { exact: true, name: "Slide 1 background hex" })).toBeVisible();
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toHaveCount(0);

  // A shape: title, position and size, color; no text controls.
  await insertPanel(page).getByRole("button", { exact: true, name: "Insert Rectangle" }).click();
  await expect(selection).toContainText("Slide 1 · Shape · Rectangle");
  await expect(selection.getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selection.getByRole("combobox", { name: "Font" })).toHaveCount(0);
  await settledCanvasHash(page);
  let hash = await readSlideHash(page, 1);
  const hex = selection.getByRole("textbox", { exact: true, name: "Hex color" });
  await hex.fill("#00ff00");
  await hex.press("Enter");
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(hash);
  await selection.getByRole("button", { exact: true, name: "Light" }).click();
  await expect(selection.getByRole("button", { exact: true, name: "Light" })).toHaveAttribute("aria-pressed", "true");
  await selection.getByRole("button", { exact: true, name: "Delete shape" }).click();
  await expect(page.locator("[data-posta-slide='1'] [data-posta-editor] [aria-label='Resize element']")).toHaveCount(0);
  await expect(selection).toContainText("Click text, media");

  // The logo: Insert uploads it the first time; W keeps its proportions; tint can be removed.
  const chooser = page.waitForEvent("filechooser");
  await insertPanel(page).getByRole("button", { exact: true, name: "Upload logo" }).click();
  await (await chooser).setFiles(fixtures.logo);
  await expect(selection).toContainText("Slide 1 · Logo");
  const width = selection.getByRole("textbox", { exact: true, name: "Width" });
  const height = selection.getByRole("textbox", { exact: true, name: "Height" });
  await expect(width).toHaveValue(/^\d+$/u);
  await width.fill("400");
  await width.press("Enter");
  await expect(height).toHaveValue("160");
  await settledCanvasHash(page);
  hash = await readSlideHash(page, 1);
  await selection.getByRole("button", { exact: true, name: "Accent" }).click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(hash);
  await selection.getByRole("button", { exact: true, name: "Remove tint" }).click();
  await expect.poll(() => readSlideHash(page, 1)).toBe(hash);
  // Removing the logo hides it on this slide only; Insert > Logo brings it back.
  await selection.getByRole("button", { exact: true, name: "Remove logo from this slide" }).click();
  await expect(page.locator("[data-posta-slide='1'] [data-posta-logo]")).toHaveCount(0);
  await insertPanel(page).getByRole("button", { exact: true, name: "Add logo" }).click();
  await expect(page.locator("[data-posta-slide='1'] [data-posta-logo]")).toHaveAttribute("data-selected", "");
});
