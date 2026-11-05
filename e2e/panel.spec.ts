import { expect, test } from "@playwright/test";

import {
  chooseFormat,
  commitField,
  fixtures,
  addLogo,
  insertPanel,
  insertVector,
  offsiteRequests,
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
  readSavedWorkspace,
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

test("format changes preserve the user's canvas zoom", async ({ page }) => {
  await openPosta(page);
  await setSlideCount(page, 3);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const before = (await slideEditor(page, 1).boundingBox())!;
  await chooseFormat(page, "Carousel");
  const after = (await slideEditor(page, 1).boundingBox())!;
  // Reel and Carousel share their width; keeping it proves zoom was retained.
  expect(after.width).toBeCloseTo(before.width, 1);
});

test("Selection follows what is selected: one Position & size, one Color, a Delete button", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  const selection = selectionPanel(page);
  // Nothing selected: the slide's own settings.
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);
  await expect(selection.getByRole("textbox", { name: /background hex/u })).toHaveCount(0);
  await expect(page.locator("[data-posta-slides]").getByRole("textbox", { exact: true, name: "Slide 1 background hex" })).toBeVisible();
  await expect(selection.getByRole("textbox", { exact: true, name: "X" })).toBeDisabled();

  // A shape: position and size, color; no text controls.
  await insertVector(page, "Shapes", "Rectangle");
  await expect(selection.getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selection.getByRole("combobox", { name: "Font" })).toHaveCount(0);
  await settledCanvasHash(page);
  let hash = await readSlideHash(page, 1);
  // Toolcraft's own color control.
  const hex = selection.getByRole("textbox", { exact: true, name: "Color hex" });
  await hex.fill("#00ff00");
  await hex.press("Enter");
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(hash);
  // Delete is on the keyboard (and the right-click menu).
  await page.locator("[data-posta-slide='1'] [data-posta-vector]").first().click();
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-posta-slide='1'] [data-posta-editor] [aria-label='Resize element']")).toHaveCount(0);
  await expect(page.locator("[data-posta-selected-slide]")).toHaveCount(1);

  // A logo: Insert > Brand uploads it, a click adds it to the slide; W keeps
  // its proportions; tint can be removed.
  const chooser = page.waitForEvent("filechooser");
  await (await openBrand(page)).getByRole("button", { exact: true, name: "Upload Logo" }).click();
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
  await openPosta(page);
  const offsite = offsiteRequests(page);
  await setGuides(page, false);
  await page.getByRole("button", { exact: true, name: "Collapse Selection section" }).click();
  await expect(page.locator("[data-posta-movement], [data-posta-selected-slide]")).toHaveCount(0);

  await insertPanel(page).getByRole("button", { exact: true, name: "Shapes" }).click();
  // Four shapes and Upload SVG; no icons here.
  await expect(page.getByRole("group", { exact: true, name: "Shapes" }).getByRole("button")).toHaveCount(5);
  await expect(page.getByRole("button", { exact: true, name: "Insert ph:heart" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Phosphor icons only: curated categories, then a search within Phosphor.
  await insertPanel(page).getByRole("button", { exact: true, name: "Icons" }).click();
  await expect(page.getByRole("combobox", { name: "Icon family" })).toHaveCount(0);
  await expect(page.getByRole("button", { exact: true, name: "Insert ph:heart" })).toBeVisible();
  await page.getByRole("textbox", { exact: true, name: "Search icons" }).fill("heart");
  await expect(page.getByRole("button", { exact: true, name: "Insert ph:heartbeat" })).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Insert ph:heartbeat" }).click();
  await expect(page.locator("[data-posta-icons]")).toHaveCount(0);
  await expect(page.locator("[data-posta-layers]")).toContainText("Icon · heartbeat");
  // Search and the icon come with the app: nothing is fetched from another site.
  expect(offsite).toEqual([]);
  // A square icon stays square.
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Height" })).toHaveValue("240");
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Color hex" })).toBeVisible();
});

test("Shapes > Upload SVG inserts an uploaded SVG, cleaned and in its own proportions", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertPanel(page).getByRole("button", { exact: true, name: "Shapes" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { exact: true, name: "Upload SVG" }).click();
  await (await chooser).setFiles(fixtures.customSvg);
  await expect(selectedLayers(page)).toHaveText(["SVG · custom shape"]);
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Width" })).toHaveValue("240");
  await expect(selectionPanel(page).getByRole("textbox", { exact: true, name: "Height" })).toHaveValue("120");
  // Scripts and event handlers are not saved.
  await expect.poll(() => readSavedWorkspace(page)).toContain("viewBox");
  const saved = await readSavedWorkspace(page);
  expect(saved).not.toContain("alert(");
});

test("Brand holds the logos and fonts", async ({ page }) => {
  await openPosta(page);
  const brand = await openBrand(page);
  await expect(brand.getByRole("button", { exact: true, name: "Upload Logo" })).toBeVisible();
  await expect(brand.getByRole("button", { exact: true, name: "Upload Font File" })).toBeVisible();
});

test("Icons: Phosphor only, 50 to start in categories, six styles, one category at a time, and search", async ({ page }) => {
  await openPosta(page);
  const offsite = offsiteRequests(page);
  await insertPanel(page).getByRole("button", { exact: true, name: "Icons" }).click();
  const picker = page.locator("[data-posta-icons]");
  const tiles = picker.getByRole("button", { name: /^Insert / });
  const clusters = picker.locator("[data-posta-icon-cluster]");
  await expect(tiles).toHaveCount(50);
  await expect(clusters).toHaveCount(10);
  await expect(clusters.first().locator("span").first()).toHaveText("Popular");

  // The style changes every icon: Regular by default, then Bold, Duotone.
  const chooseStyle = async (style: string) => {
    await picker.getByRole("combobox", { name: "Icon style" }).click();
    await page.getByRole("option", { exact: true, name: style }).click();
  };
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart");
  await chooseStyle("Bold");
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart-bold");
  await chooseStyle("Duotone");
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart-duotone");

  // One category shows all of its icons.
  await picker.getByRole("combobox", { name: "Icon category" }).click();
  await page.getByRole("option", { exact: true, name: "Arrows" }).click();
  await expect(clusters).toHaveCount(1);
  await expect(tiles).toHaveCount(20);
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:arrow-right-duotone");

  // A search looks through Phosphor's names and tags and shows each icon
  // once, best match first, in the chosen style.
  await chooseStyle("Fill");
  await picker.getByRole("textbox", { exact: true, name: "Search icons" }).fill("heart");
  await expect(tiles.first()).toHaveAccessibleName("Insert ph:heart-fill");
  await expect(picker.getByRole("button", { exact: true, name: "Insert ph:heartbeat-fill" })).toBeVisible();
  const names = await tiles.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(names.every((name) => name?.endsWith("-fill"))).toBe(true);
  expect(new Set(names).size).toBe(names.length);
  // A tag finds icons whose name doesn't say it.
  await picker.getByRole("textbox", { exact: true, name: "Search icons" }).fill("money");
  await expect(picker.getByRole("button", { exact: true, name: "Insert ph:currency-dollar-fill" })).toBeVisible();
  expect(offsite).toEqual([]);
});

test("Selection's color swatch opens the picker just outside the panel", async ({ page }) => {
  await openPosta(page);
  await setGuides(page, false);
  await insertVector(page, "Shapes", "Rectangle");
  const selection = selectionPanel(page);
  // Let the panel finish scrolling to Selection before clicking in it.
  await waitForSelectionReveal(page);
  await selection.getByRole("button", { exact: true, name: "Pick Color" }).click();
  const popup = page.locator(".posta-color-popup");
  await expect(popup).toContainText("Colour Picker");
  // 8 px left of the panel, opening in HEX with the opacity beside it.
  await expect.poll(async () => {
    const panel = (await page.locator('[data-panel-id="properties"]').boundingBox())!;
    const box = (await popup.boundingBox())!;
    return Math.round(panel.x - (box.x + box.width));
  }).toBe(8);
  await expect(popup.getByRole("textbox", { exact: true, name: "Hex color" })).toBeVisible();
  await expect(popup.getByRole("textbox", { exact: true, name: "Color opacity" })).toBeVisible();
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

test("a new slide glides into view clear of the panel; zoom stays, and deleting leaves the view alone", async ({ page }) => {
  await openPosta(page);
  // Not setSlideCount: it zooms out to show the new slides.
  const setCount = async (count: number) => {
    const input = page.getByRole("textbox", { exact: true, name: "Number of slides" });
    await input.fill(String(count));
    await input.press("Enter");
    await expect(page.locator("[data-posta-slide]")).toHaveCount(count);
  };
  const box = (number: number) => page.locator(`[data-posta-slide="${number}"] canvas`).boundingBox();
  const panelLeft = async () => (await page.locator("[data-toolcraft-controls-panel-shell]").boundingBox())!.x;
  // Whether slide N sits fully left of the panel and right of the ruler.
  const clear = async (number: number) => {
    const slide = (await box(number))!;
    return slide.x >= 24 && slide.x + slide.width <= (await panelLeft()) - 16;
  };
  const width = (await box(1))!.width;

  await setCount(4);
  await expect.poll(() => clear(4)).toBe(true);
  // Zoom never changes: the slide is as wide on screen as before.
  expect((await box(4))!.width).toBeCloseTo(width, 0);

  // Duplicate slide 4 (on screen): the copy, slide 5, comes into view.
  await page.getByRole("button", { exact: true, name: "Slide 4 options" }).click();
  await page.getByRole("menuitem", { name: "Duplicate slide" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(5);
  await expect.poll(() => clear(5)).toBe(true);

  // Deleting doesn't move the view.
  await page.waitForTimeout(500);
  const before = await box(4);
  await page.getByRole("button", { exact: true, name: "Slide 5 options" }).click();
  await page.getByRole("menuitem", { name: "Delete slide" }).click();
  await expect(page.locator("[data-posta-slide]")).toHaveCount(4);
  await page.waitForTimeout(500);
  expect(await box(4)).toEqual(before);
});

test("panel text can't be highlighted, but fields can still be typed into", async ({ page }) => {
  await openPosta(page);
  const panel = page.locator("[data-toolcraft-controls-panel-shell]");
  // Selecting the whole panel (a drag in from the canvas, select-all, a
  // triple-click) highlights none of its text.
  const highlighted = await panel.evaluate((node) => {
    const selection = window.getSelection()!;
    selection.selectAllChildren(node);
    const text = selection.toString();
    selection.removeAllRanges();
    return text;
  });
  expect(highlighted.trim()).toBe("");
  // Fields still take a caret and typing.
  const count = panel.getByRole("textbox", { exact: true, name: "Number of slides" });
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
  const hex = color.getByRole("textbox", { exact: true, name: "Color hex" });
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
  const hex = color.getByRole("textbox", { exact: true, name: "Color hex" });
  await commitField(page, color, "Color hex", "12AB34");
  await expect(hex).toHaveValue(/12AB34/iu);
  const rectangle = (await page.locator("[data-posta-vector]").first().boundingBox())!;
  await insertVector(page, "Shapes", "Ellipse");
  await expect(hex).not.toHaveValue(/12AB34/iu);
  await color.getByRole("button", { exact: true, name: "Pick a color from a slide" }).click();
  // The fallback installs its pointer listener in a deferred task, after
  // the click that enabled it. Let that task run before sending the pick.
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  // The rectangle's corner, outside the ellipse.
  await page.mouse.click(rectangle.x + 4, rectangle.y + 4);
  await expect(hex).toHaveValue(/12AB34/iu);
  // The pick was the whole click: the ellipse is still the one selected.
  await expect(selectedLayers(page)).toHaveText([/ellipse/iu]);
});

test("a toolbar or playback tooltip shows outside its chip, drawn above every frame", async ({ page }) => {
  await openPosta(page);
  for (const [name, panelId] of [["Zoom in", "toolbar"], ["Play playback", "timeline"]] as const) {
    await page.getByRole("button", { exact: true, name }).hover();
    const tooltip = page.locator('[data-slot="tooltip-content"]', { hasText: name });
    await expect(tooltip).toBeVisible();
    await page.waitForTimeout(300); // the open animation
    const tip = (await tooltip.boundingBox())!;
    const chip = (await page.locator(`[data-panel-id="${panelId}"].floating-popup-surface`).boundingBox())!;
    // Clear of the chip, on whichever side it opened.
    expect(tip.y + tip.height <= chip.y || tip.y >= chip.y + chip.height).toBe(true);
    // Nothing is painted over it (it ignores the pointer, so allow hits for the check).
    const onTop = await tooltip.evaluate((popup) => {
      (popup as HTMLElement).style.pointerEvents = "auto";
      const r = popup.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      (popup as HTMLElement).style.pointerEvents = "";
      return popup.contains(hit);
    });
    expect(onTop).toBe(true);
    await page.mouse.move(0, 400);
  }
});

test("Tab never lands on controls hidden in a collapsed section", async ({ browser }) => {
  // Without motion the collapse has no transition, so the hidden body stays mounted.
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await openPosta(page);
  const panel = page.locator("[data-toolcraft-controls-panel-shell]");
  await panel.getByRole("button", { exact: true, name: "Collapse Slides section" }).click();
  await expect(panel.locator('[data-slot="panel-section-collapsible-body"][data-collapsed="true"]').first()).toBeAttached();
  await panel.getByRole("button", { exact: true, name: "Expand Slides section" }).focus();
  const landedInHidden: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const hidden = await page.evaluate(() => document.activeElement?.closest('[data-slot="panel-section-collapsible-body"][data-collapsed="true"]') ? document.activeElement.outerHTML.slice(0, 80) : null);
    if (hidden) landedInHidden.push(hidden);
  }
  expect(landedInHidden).toEqual([]);
  await page.close();
});

test("an empty working slide says how to start, until something is on it", async ({ page }) => {
  await openPosta(page);
  const hint = page.locator("[data-posta-slide='1'] [data-posta-empty-hint]");
  await expect(hint).toHaveText("Add text or media to start");
  // Screen-size text at any zoom, and never part of the slide canvas.
  expect(await hint.evaluate((node) => parseFloat(getComputedStyle(node).fontSize) * node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth)).toBeGreaterThanOrEqual(12);
  await insertPanel(page).getByRole("button", { exact: true, name: "Add text" }).click();
  await expect(hint).toHaveCount(0);
});

test("field labels such as Position and Effect read at 4.5:1 or more, in light and dark", async ({ page }) => {
  await openPosta(page);
  await insertPanel(page).getByRole("button", { exact: true, name: "Add text" }).click();
  await page.keyboard.type("Hi");
  await page.keyboard.press("Escape");
  const measure = () => page.evaluate(() => {
    const luminance = ([r, g, b]: number[]) => [r, g, b].map((v) => { const c = v! / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
    // The panel surface, in the current theme (#0a0a0e dark, #ffffff light).
    const panel = document.querySelector<HTMLElement>('[data-panel-id="properties"]')!;
    const surface = rgba(getComputedStyle(panel).getPropertyValue("--posta-panel-bg").trim()).slice(0, 3);
    const result: Record<string, number> = {};
    for (const label of document.querySelectorAll<HTMLElement>('[data-slot="template-field-label-text"]')) {
      const name = label.textContent?.trim() ?? "";
      if (name !== "Position" && name !== "Effect") continue;
      let alpha = 1;
      for (let node: HTMLElement | null = label; node; node = node.parentElement) alpha *= Number(getComputedStyle(node).opacity);
      const [r, g, b, a] = rgba(getComputedStyle(label).color);
      alpha *= a! / 255;
      const mixed = [r!, g!, b!].map((v, i) => v * alpha + surface[i]! * (1 - alpha));
      const [hi, lo] = [luminance(mixed), luminance(surface)].sort((x, y) => y - x);
      result[name] = (hi! + 0.05) / (lo! + 0.05);
    }
    return result;
  });
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByRole("button", { exact: true, name: "Dark theme" }).click();
    await expect(page.locator("[data-toolcraft-theme]").first()).toHaveAttribute("data-toolcraft-theme", theme);
    const ratios = await measure();
    expect(Object.keys(ratios).sort()).toEqual(["Effect", "Position"]);
    for (const ratio of Object.values(ratios)) expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
  }
});

test("small controls take clicks across a 24 px area (Position cells across their full 22 px pitch)", async ({ page }) => {
  await openPosta(page);
  await insertPanel(page).getByRole("button", { exact: true, name: "Add text" }).click();
  await page.keyboard.type("Hi");
  await page.keyboard.press("Escape");
  // Whether presses `size / 2 - 1` px above and below the centre still land on the control.
  const reaches = (selector: string, size: number) => page.locator(selector).first().evaluate((element, size) => {
    element.scrollIntoView({ block: "center" });
    const box = element.getBoundingClientRect();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2, reach = size / 2 - 1;
    return [-reach, reach].every((dy) => { const hit = document.elementFromPoint(cx, cy + dy); return !!hit && (hit === element || element.contains(hit)); });
  }, size);
  expect(await reaches('[data-slot="tooltip-trigger"][aria-label$=" help"]', 24)).toBe(true);
  expect(await reaches("[data-posta-slide='1'] [aria-label='Select slide 1']", 24)).toBe(true);
  expect(await reaches("[data-posta-slide='1'] [aria-label='Slide 1 options']", 24)).toBe(true);
  expect(await reaches(".posta-anchor-cell", 22)).toBe(true);
});

test("the Icons list never ends on a category title without its icons", async ({ page }) => {
  await openPosta(page);
  await insertPanel(page).getByRole("button", { exact: true, name: "Icons" }).click();
  const results = page.getByRole("group", { exact: true, name: "Icons" });
  await expect(results.locator("[data-posta-icon-cluster]").first().getByRole("button").first()).toBeVisible();
  const cut = await results.evaluate((list) => {
    const bottom = list.getBoundingClientRect().bottom;
    return [...list.querySelectorAll("[data-posta-icon-cluster]")].filter((cluster) => {
      const title = cluster.firstElementChild!.getBoundingClientRect();
      const firstTile = cluster.querySelector("button")!.getBoundingClientRect();
      return title.top < bottom && firstTile.bottom > bottom + 0.5;
    }).map((cluster) => cluster.getAttribute("aria-label"));
  });
  expect(cut).toEqual([]);
});
