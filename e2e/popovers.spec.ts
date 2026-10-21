import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  fixtures,
  insertPanel,
  insertVector,
  openPosta,
  selectionPanel,
  setGuides,
  slideEditor,
  waitForSelectionReveal,
} from "./posta-test-helpers";

// Every popover and menu closes when a press lands outside it, including on a
// slide (which stops its own presses from bubbling).

async function pressOnSlide(page: Page): Promise<void> {
  const slide = (await slideEditor(page, 1).boundingBox())!;
  await page.mouse.click(slide.x + 12, slide.y + slide.height - 12);
}

async function closesOnSlidePress(page: Page, open: () => Promise<void>, popup: Locator): Promise<void> {
  await open();
  await expect(popup).toBeVisible();
  await pressOnSlide(page);
  await expect(popup).toBeHidden();
}

test("Insert's popovers, the slide menu and Export as close on a press on the slide", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  const insert = insertPanel(page);
  await closesOnSlidePress(page, () => insert.getByRole("button", { exact: true, name: "Shapes" }).click(), page.getByRole("button", { name: /^Insert Rectangle/u }));
  await closesOnSlidePress(page, () => insert.getByRole("button", { exact: true, name: "Icons" }).click(), page.getByRole("searchbox").or(page.getByPlaceholder(/search/iu)).first());
  await closesOnSlidePress(page, () => insert.getByRole("button", { exact: true, name: "Brand: logo and fonts" }).click(), page.getByText("Logos", { exact: true }).first());
  await closesOnSlidePress(page, () => page.getByRole("button", { exact: true, name: "Slide 1 options" }).click(), page.getByRole("menuitem", { name: "Duplicate slide" }));
  await closesOnSlidePress(page, () => page.getByRole("button", { exact: true, name: "Export as ..." }).click(), page.getByRole("menuitem", { exact: true, name: "PNG" }));
});

test("the color picker, the arrange menu and the media library close on a press on the slide", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  await waitForSelectionReveal(page);
  await closesOnSlidePress(page, () => selectionPanel(page).getByRole("button", { exact: true, name: "Pick Color Picker" }).click(), page.locator(".posta-color-popup"));
  const shape = page.locator("[data-posta-vector]").first();
  await closesOnSlidePress(page, () => shape.click({ button: "right" }), page.getByRole("menu"));
  await page.locator("input[data-posta-media-input]").setInputFiles(fixtures.photo);
  const library = page.getByRole("dialog", { name: "Uploaded media" });
  await expect(library).toBeVisible();
  await pressOnSlide(page);
  await expect(library).toBeHidden();
});
