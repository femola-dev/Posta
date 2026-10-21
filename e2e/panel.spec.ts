import { expect, test } from "@playwright/test";

import {
  chooseFormat,
  commitField,
  fixtures,
  addLogo,
  insertPanel,
  insertVector,
  mockIconify,
  openBrand,
  openPosta,
  readSlideHash,
  selectionPanel,
  setGuides,
  setSlideCount,
  settledCanvasHash,
  slideEditor,
  waitForSelectionReveal,
  selectedLayers,
} from "./posta-test-helpers";

const sectionTitles = (page: import("@playwright/test").Page) =>
  page.locator("[data-toolcraft-controls-panel-shell] [data-slot=control-section-header]").allInnerTexts();

test("the panel reads Slides, Insert, Selection, with runtime settings last", async ({ page }) => {
  await openPosta(page);
  const titles = (await sectionTitles(page)).map((title) => title.trim().toUpperCase());
  const at = (title: string) => titles.findIndex((entry) => entry.startsWith(title));
  expect(at("SLIDES")).toBe(0);
  expect(at("INSERT")).toBe(1);
  expect(at("SELECTION")).toBe(2);
  expect(at("SETTINGS")).toBeGreaterThan(2);
  for (const old of ["BRAND", "MOVEMENT", "SHAPES & ICONS", "COLOR", "MEDIA", "TYPOGRAPHY", "LOGO FILE"]) expect(at(old)).toBe(-1);
  // Insert is one row: Text, Media, Shapes, Icons, Brand.
  const tiles = insertPanel(page).getByRole("group", { exact: true, name: "Insert" }).getByRole("button");
  await expect(tiles).toHaveText(["Text", "Media", "Shapes", "Icons", "Brand"]);
  // Posta sections have no header Reset: it would wipe every slide.
  for (const title of ["Slides", "Insert", "Selection"]) {
    await expect(page.getByRole("button", { exact: true, name: `Reset ${title} section` })).toHaveCount(0);
  }
  // Format is on screen without scrolling the panel.
  const format = page.locator("[data-posta-slides]").getByRole("radio", { exact: true, name: "Reel" })
    .or(page.locator("[data-posta-slides]").getByRole("button", { exact: true, name: "Reel" }));
  const box = (await format.first().boundingBox())!;
  expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height / 2);
});

test("a format change fits every slide on screen, clear of the panel", async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 3);
  await chooseFormat(page, "Story");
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

  // A shape: position and size, color; no text controls.
  await insertVector(page, "Shapes", "Rectangle");
  await expect(selection.getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selection.getByRole("combobox", { name: "Font" })).toHaveCount(0);
  await settledCanvasHash(page);
  let hash = await readSlideHash(page, 1);
  // Toolcraft's own color control.
  const hex = selection.getByRole("textbox", { exact: true, name: "Color Picker hex" });
  await hex.fill("#00ff00");
  await hex.press("Enter");
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(hash);
  // Delete is on the keyboard (and the right-click menu).
  await page.locator("[data-posta-slide='1'] [data-posta-vector]").first().click();
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-posta-slide='1'] [data-posta-editor] [aria-label='Resize element']")).toHaveCount(0);
  await expect(selection).toContainText(/Slide \d+ background/);

  // A logo: Insert > Brand uploads it, a click adds it to the slide; W keeps
  // its proportions; tint can be removed.
  const chooser = page.waitForEvent("filechooser");
  await (await openBrand(page)).getByRole("button", { exact: true, name: "Upload logos" }).click();
  await (await chooser).setFiles(fixtures.logo);
  await page.keyboard.press("Escape");
  await addLogo(page);
  const width = selection.getByRole("textbox", { exact: true, name: "Width" });
  const height = selection.getByRole("textbox", { exact: true, name: "Height" });
  await expect(width).toHaveValue(/^\d+$/u);
  await width.fill("400");
  await width.press("Enter");
  await expect(height).toHaveValue("160");
  await settledCanvasHash(page);
  hash = await readSlideHash(page, 1);
  await commitField(page, selection, "Tint hex", "#FF5A36");
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(hash);
  await selection.getByRole("button", { exact: true, name: "Remove tint" }).click();
  await expect.poll(() => readSlideHash(page, 1)).toBe(hash);
  // Removing it takes it off this slide; the file stays in Brand to add again.
  await page.locator("[data-posta-slide='1'] [data-posta-logo]").click();
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-posta-slide='1'] [data-posta-logo]")).toHaveCount(0);
  await addLogo(page);
  await expect(page.locator("[data-posta-slide='1'] [data-posta-logo]")).toHaveAttribute("data-selected", "");
});

test("Shapes and Icons are separate popovers, and inserting opens a collapsed Selection", async ({ page }) => {
  const iconify = await mockIconify(page);
  await openPosta(page);
  await setGuides(page, false);
  await page.getByRole("button", { exact: true, name: "Collapse Selection section" }).click();
  await expect(page.locator("[data-posta-movement], [data-posta-selected-slide]")).toHaveCount(0);

  await insertPanel(page).getByRole("button", { exact: true, name: "Shapes" }).click();
  // Four shapes and Custom SVG; no icons here.
  await expect(page.getByRole("group", { exact: true, name: "Shapes" }).getByRole("button")).toHaveCount(5);
  await expect(page.getByRole("button", { exact: true, name: "Insert ph:heart" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Families are available immediately; All icon sets keeps curated categories.
  await insertPanel(page).getByRole("button", { exact: true, name: "Icons" }).click();
  await page.getByRole("combobox", {name: "Icon family"}).click();
  await page.getByRole("option", {name: "All icon sets", exact:true}).click();
  await expect(page.getByRole("button", { exact: true, name: "Insert ph:heart" })).toBeVisible();
  await page.getByRole("textbox", { exact: true, name: "Search icons" }).fill("heart");
  await expect(page.getByRole("button", { exact: true, name: "Insert mdi:heart-pulse" })).toBeVisible();
  expect(iconify.some((request) => request.startsWith("/search?") && request.includes("query=heart+style%3Astroke"))).toBe(true);
  await page.getByRole("button", { exact: true, name: "Insert mdi:heart-pulse" }).click();
  await expect(page.locator("[data-posta-icons]")).toHaveCount(0);
  await expect(page.locator("[data-posta-layers]")).toContainText("Icon · heart pulse");
  expect(iconify).toContain("/mdi/heart-pulse.svg");
  // A square icon stays square.
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Height" })).toHaveValue("240");
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Color Picker hex" })).toBeVisible();
});

test("Shapes > Custom SVG inserts an uploaded SVG, cleaned and in its own proportions", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertPanel(page).getByRole("button", { exact: true, name: "Shapes" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { exact: true, name: "Custom SVG" }).click();
  await (await chooser).setFiles(fixtures.customSvg);
  await expect(selectedLayers(page)).toHaveText(["SVG · custom shape"]);
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Height" })).toHaveValue("120");
  // Scripts and event handlers are not saved.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("toolcraft:posta:state:v2") ?? "")).toContain("viewBox");
  const saved = await page.evaluate(() => localStorage.getItem("toolcraft:posta:state:v2") ?? "");
  expect(saved).not.toContain("alert(");
});

test("Brand holds the logos and fonts", async ({ page }) => {
  await openPosta(page);
  const brand = await openBrand(page);
  await expect(brand.getByRole("button", { exact: true, name: "Upload logos" })).toBeVisible();
  await expect(brand.getByRole("button", { exact: true, name: "Upload font" })).toBeVisible();
});

test("Icons: 50 to start in category clusters, a style switch, one category at a time, and style-filtered search", async ({ page }) => {
  const iconify = await mockIconify(page);
  await openPosta(page);
  await insertPanel(page).getByRole("button", { exact: true, name: "Icons" }).click();
  await page.getByRole("combobox", {name: "Icon family"}).click();
  await page.getByRole("option", {name: "All icon sets", exact:true}).click();
  const picker = page.locator("[data-posta-icons]");
  const tiles = picker.getByRole("button", { name: /^Insert / });
  const clusters = picker.locator("[data-posta-icon-cluster]");
  await expect(tiles).toHaveCount(50);
  await expect(clusters).toHaveCount(10);
  await expect(clusters.first().locator("span").first()).toHaveText("Popular");

  // The style switch changes every icon: line by default, then fill, duotone.
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart");
  await picker.getByRole("radio", { name: "Fill" }).or(picker.getByRole("button", { exact: true, name: "Fill" })).first().click();
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart-fill");
  await picker.getByRole("radio", { name: "Duotone" }).or(picker.getByRole("button", { exact: true, name: "Duotone" })).first().click();
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart-duotone");

  // One category shows all of its icons.
  await picker.getByRole("combobox", { name: "Icon category" }).click();
  await page.getByRole("option", { exact: true, name: "Arrows" }).click();
  await expect(clusters).toHaveCount(1);
  await expect(tiles).toHaveCount(20);
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:arrow-right-duotone");

  // Searching in duotone asks Iconify for duotone icons and keeps only those,
  // grouped by icon set.
  await picker.getByRole("radio", { name: "Fill" }).or(picker.getByRole("button", { exact: true, name: "Fill" })).first().click();
  await picker.getByRole("textbox", { exact: true, name: "Search icons" }).fill("heart");
  await expect(picker.getByRole("button", { exact: true, name: "Insert mdi:heart" })).toBeVisible();
  // Fill drops the outline icon from the results.
  await expect(picker.getByRole("button", { exact: true, name: "Insert mdi:heart-outline" })).toHaveCount(0);
  expect(iconify.some((request) => request.includes("query=heart+style%3Afill"))).toBe(true);
  await expect(clusters).toHaveCount(1);
  await expect(clusters.first()).toContainText("Material Design Icons");
  await picker.getByRole("radio", { name: "Duotone" }).or(picker.getByRole("button", { exact: true, name: "Duotone" })).first().click();
  await expect(picker).toContainText('No duotone icons match "heart"');
  expect(iconify.some((request) => request.includes("query=heart+duotone"))).toBe(true);
});

test("Selection's color swatch opens the picker just outside the panel", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const selection = selectionPanel(page);
  // Let the panel finish scrolling to Selection before clicking in it.
  await waitForSelectionReveal(page);
  await selection.getByRole("button", { exact: true, name: "Pick Color Picker" }).click();
  const popup = page.locator(".posta-color-popup");
  await expect(popup).toContainText("Colour Picker");
  // 8 px left of the panel, opening in HEX with the opacity beside it.
  await expect.poll(async () => {
    const panel = (await page.locator('[data-panel-id="properties"]').boundingBox())!;
    const box = (await popup.boundingBox())!;
    return Math.round(panel.x - (box.x + box.width));
  }).toBe(8);
  await expect(popup.getByRole("textbox", { exact: true, name: "Hex color" })).toBeVisible();
  await expect(popup.getByRole("textbox", { exact: true, name: "Color Picker opacity" })).toBeVisible();
  await settledCanvasHash(page);
  const before = await readSlideHash(page, 1);
  // Clicking in the color area recolors the shape.
  const area = (await popup.getByLabel("Color saturation and brightness", { exact: true }).boundingBox())!;
  await page.mouse.click(area.x + area.width * 0.2, area.y + area.height * 0.8);
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(before);
  await popup.getByRole("button", { exact: true, name: "Close color picker" }).click();
  await expect(popup).toHaveCount(0);
});

test("Insert is always open, and an empty slide shows no prompt card", async ({ page }) => {
  await openPosta(page);
  const panel = page.locator("[data-toolcraft-controls-panel-shell]");
  await expect(panel.getByRole("button", { exact: true, name: "Collapse Insert section" })).toHaveCount(0);
  await expect(panel.getByRole("button", { exact: true, name: "Expand Insert section" })).toHaveCount(0);
  await expect(page.getByRole("group", { exact: true, name: "Insert" })).toBeVisible();
  await expect(page.getByText("This slide is empty.")).toHaveCount(0);
  await expect(page.getByText("Click something on the slide")).toHaveCount(0);
});

test("adding, duplicating and deleting slides keeps the canvas zoom and position", async ({ page }) => {
  await openPosta(page);
  // Not setSlideCount: it zooms out to show the new slides.
  const setCount = async (count: number) => {
    const input = page.getByRole("textbox", { exact: true, name: "Number of slides" });
    await input.fill(String(count));
    await input.press("Enter");
    await expect(page.locator("[data-posta-slide]")).toHaveCount(count);
  };
  // Slide 1's place and size on screen reflect both the zoom and the pan.
  const firstSlide = page.locator('[data-posta-slide="1"] canvas');
  const view = () => firstSlide.boundingBox();
  const before = await view();
  expect(before).not.toBeNull();

  await setCount(3);
  expect(await view()).toEqual(before);

  // Slide 1's menu: the other slides may sit off screen, since the view stays put.
  await page.getByRole("button", { exact: true, name: "Slide 1 options" }).click();
  await page.getByRole("menuitem", { name: "Duplicate slide" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(4);
  expect(await view()).toEqual(before);

  await page.getByRole("button", { exact: true, name: "Slide 1 options" }).click();
  await page.getByRole("menuitem", { name: "Delete slide" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(3);
  expect(await view()).toEqual(before);

  await setCount(1);
  expect(await view()).toEqual(before);
});

test("panel text can't be highlighted, but fields can still be typed into", async ({ page }) => {
  await openPosta(page);
  const panel = page.locator("[data-toolcraft-controls-panel-shell]");
  const userSelect = (locator: ReturnType<typeof page.locator>) =>
    locator.evaluate((node) => getComputedStyle(node).userSelect || getComputedStyle(node).webkitUserSelect);
  await expect.poll(() => userSelect(panel.getByText("Format", { exact: true }).first())).toBe("none");
  await expect.poll(() => userSelect(page.getByRole("group", { exact: true, name: "Insert" }))).toBe("none");
  // Select everything: no panel text ends up in the selection.
  await panel.getByText("Format", { exact: true }).first().click();
  await page.keyboard.press("ControlOrMeta+A");
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).not.toContain("Format");
  // Fields keep their own selection and caret.
  const count = panel.getByRole("textbox", { exact: true, name: "Number of slides" });
  await expect.poll(() => userSelect(count)).not.toBe("none");
  await count.fill("2");
  await count.press("Enter");
  await expect(page.locator("[data-posta-slide]")).toHaveCount(2);
});

test("Color is one row, swatch, hex and opacity, with the eyedropper beside it", async ({ page }) => {
  // Chromium's EyeDropper, answering with a fixed color.
  await page.addInitScript(() => {
    (window as { EyeDropper?: unknown }).EyeDropper = class {
      open() { return Promise.resolve({ sRGBHex: "#12ab34" }); }
    };
  });
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const color = page.locator("[data-posta-color]");
  await expect(color).not.toContainText("Color Picker");
  const hex = color.getByRole("textbox", { exact: true, name: "Color Picker hex" });
  await expect(hex).not.toHaveValue(/12AB34/iu);
  const before = await readSlideHash(page, 1);
  await color.getByRole("button", { exact: true, name: "Pick a color from the screen" }).click();
  await expect(hex).toHaveValue(/12AB34/iu);
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(before);
});

test("without the browser's eyedropper (Safari, Firefox), the eyedropper picks a color from a slide", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { EyeDropper?: unknown }).EyeDropper;
  });
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const color = page.locator("[data-posta-color]");
  const hex = color.getByRole("textbox", { exact: true, name: "Color Picker hex" });
  await commitField(page, color, "Color Picker hex", "12AB34");
  await expect(hex).toHaveValue(/12AB34/iu);
  const rectangle = (await page.locator("[data-posta-vector]").first().boundingBox())!;
  await insertVector(page, "Shapes", "Ellipse");
  await expect(hex).not.toHaveValue(/12AB34/iu);
  await color.getByRole("button", { exact: true, name: "Pick a color from a slide" }).click();
  // The rectangle's corner, outside the ellipse.
  await page.mouse.click(rectangle.x + 4, rectangle.y + 4);
  await expect(hex).toHaveValue(/12AB34/iu);
  // The pick was the whole click: the ellipse is still the one selected.
  await expect(selectedLayers(page)).toHaveText([/ellipse/iu]);
});
