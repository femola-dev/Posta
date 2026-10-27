import { existsSync, readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  addText,
  downloadImage,
  fixtures,
  movement,
  openPosta,
  readSlideHash,
  setGuides,
  textBoxes,
  typeIntoEditingBox,
  typography,
  settled,
  reloadPosta,
} from "./posta-test-helpers";

type FakeFont = { family: string; fullName: string; postscriptName: string; style: string };

// Real macOS fonts, so `local()` resolves to actual glyphs.
const macFonts: FakeFont[] = [
  { family: "Georgia", fullName: "Georgia", postscriptName: "Georgia", style: "Regular" },
  { family: "Georgia", fullName: "Georgia Bold", postscriptName: "Georgia-Bold", style: "Bold" },
  { family: "Helvetica Neue", fullName: "Helvetica Neue", postscriptName: "HelveticaNeue", style: "Regular" },
  { family: "Helvetica Neue", fullName: "Helvetica Neue Bold", postscriptName: "HelveticaNeue-Bold", style: "Bold" },
  { family: "Helvetica Neue", fullName: "Helvetica Neue Italic", postscriptName: "HelveticaNeue-Italic", style: "Italic" },
];

/**
 * Stands in for Chrome's Local Font Access API: the permission is "prompt"
 * until the font list is first read, then "granted" for the rest of the tab.
 */
async function fakeLocalFonts(page: Page, fonts: FakeFont[]): Promise<void> {
  await page.addInitScript((list) => {
    const granted = () => sessionStorage.getItem("posta-test-local-fonts") === "granted";
    (window as unknown as { queryLocalFonts: () => Promise<FakeFont[]> }).queryLocalFonts = async () => {
      sessionStorage.setItem("posta-test-local-fonts", "granted");
      return list;
    };
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = ((descriptor: PermissionDescriptor) =>
      descriptor.name === ("local-fonts" as PermissionName)
        ? Promise.resolve({ state: granted() ? "granted" : "prompt" } as PermissionStatus)
        : query(descriptor)) as typeof navigator.permissions.query;
  }, fonts);
}

const fontPicker = (page: Page) => typography(page).getByRole("combobox", { name: "Font" });

test("installed fonts appear after one click and style text boxes", async ({ page }) => {
  await fakeLocalFonts(page, macFonts);
  await openPosta(page);
  await setGuides(page, false);

  // System font first, to compare against.
  await addText(page);
  await typeIntoEditingBox(page, "Hello Georgia");
  await expect(fontPicker(page)).toContainText("System font");
  await textBoxes(page).first().click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe("missing");
  const systemHash = await readSlideHash(page, 1);
  const width = movement(page).getByRole("textbox", { exact: true, name: "Width" });
  const height = movement(page).getByRole("textbox", { exact: true, name: "Height" });
  const systemWidth = Number(await width.inputValue());
  const lineHeight = await height.inputValue();

  // The font list is read only after the click.
  await fontPicker(page).click();
  await expect(page.getByRole("option", { exact: true, name: "Georgia" })).toHaveCount(0);
  await page.getByRole("button", { name: "Click here to use fonts installed on your machine" }).click();
  await expect(page.getByRole("option", { exact: true, name: "Georgia" })).toBeVisible();
  await page.getByRole("textbox", { name: "Search fonts" }).fill("geor");
  await expect(page.getByRole("option", { exact: true, name: "Helvetica Neue" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Search fonts" }).press("Enter");

  await expect(fontPicker(page)).toContainText("Georgia");
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(systemHash);
  // The box was as wide as its text, so it hugs the text in the new font
  // (measured once Georgia has loaded) and stays one line.
  await expect.poll(async () => Number(await width.inputValue())).not.toBe(systemWidth);
  await expect(height).toHaveValue(lineHeight);
  // One undo step reverts the font and the refit together.
  await textBoxes(page).first().click();
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(width).toHaveValue(String(systemWidth));
  await expect(fontPicker(page)).toContainText("System font");
  await expect(width).toHaveValue(String(systemWidth));
  await page.keyboard.press("ControlOrMeta+Shift+Z");
  await expect(fontPicker(page)).toContainText("Georgia");
  const georgiaHash = await readSlideHash(page, 1);

  // Weights come from the installed faces.
  await typography(page).getByRole("combobox", { name: "Weight" }).click();
  await page.getByRole("option", { exact: true, name: "Bold · 700" }).click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(georgiaHash);

  // Export waits for the installed face and succeeds.
  const download = await downloadImage(page);
  expect(download.suggestedFilename()).toMatch(/\.(png|jpe?g)$/u);

  // After a reload the permission is remembered and the list loads by itself.
  const boldHash = await readSlideHash(page, 1);
  await reloadPosta(page);
  await textBoxes(page).first().click();
  await expect(fontPicker(page)).toContainText("Georgia");
  await expect(typography(page)).not.toContainText("isn't installed");
  await expect.poll(() => readSlideHash(page, 1)).toBe(boldHash);
});

test("a blocked permission explains itself", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { queryLocalFonts: () => Promise<never> }).queryLocalFonts = async () => {
      throw new DOMException("User denied", "NotAllowedError");
    };
  });
  await openPosta(page);
  await addText(page);
  await typeIntoEditingBox(page, "Blocked");
  await fontPicker(page).click();
  await page.getByRole("button", { name: "Click here to use fonts installed on your machine" }).click();
  await expect(page.getByText("Fonts are blocked for this site.")).toBeVisible();
  await expect(page.getByText("bar › Site settings › Fonts › Allow.")).toBeVisible();
});

test("while Chrome's permission prompt is open the picker says so, then lists the fonts once allowed", async ({ page }) => {
  // A site that hasn't been allowed yet (permission is per site: localhost
  // being allowed says nothing about the deployed site).
  await page.addInitScript((list) => {
    const status = new EventTarget() as EventTarget & { state: string };
    status.state = "prompt";
    const w = window as unknown as { postaTestAllowFonts: () => void; queryLocalFonts: () => Promise<unknown[]> };
    let allow: () => void = () => undefined;
    w.queryLocalFonts = () => new Promise((resolve) => {
      allow = () => {
        status.state = "granted";
        status.dispatchEvent(new Event("change"));
        resolve(list);
      };
    });
    w.postaTestAllowFonts = () => allow();
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = ((descriptor: PermissionDescriptor) =>
      descriptor.name === ("local-fonts" as PermissionName) ? Promise.resolve(status as unknown as PermissionStatus) : query(descriptor)) as typeof navigator.permissions.query;
  }, macFonts);
  await openPosta(page);
  await addText(page);
  await typeIntoEditingBox(page, "Waiting");
  await fontPicker(page).click();
  await page.getByRole("button", { name: "Click here to use fonts installed on your machine" }).click();
  await expect(page.getByText("Your browser is asking to share your fonts:")).toBeVisible();
  await expect(page.getByText("click Allow by the address bar.")).toBeVisible();
  await page.evaluate(() => (window as unknown as { postaTestAllowFonts: () => void }).postaTestAllowFonts());
  await expect(page.getByRole("option", { exact: true, name: "Georgia" })).toBeVisible();
});

test("the picker stays fast with 1,500 installed families", async ({ page }) => {
  const many: FakeFont[] = [...macFonts];
  for (let i = 0; i < 1500; i += 1) {
    for (const style of ["Regular", "Bold", "Italic", "Bold Italic"]) {
      const family = `Test Family ${String(i).padStart(4, "0")}`;
      many.push({ family, fullName: `${family} ${style}`, postscriptName: `${family}-${style}`.replace(/\s/gu, ""), style });
    }
  }
  await fakeLocalFonts(page, many);
  await openPosta(page);
  await addText(page);
  await typeIntoEditingBox(page, "Many fonts");

  await fontPicker(page).click();
  const listStart = Date.now();
  await page.getByRole("button", { name: "Click here to use fonts installed on your machine" }).click();
  await expect(page.getByRole("option", { exact: true, name: "Georgia" })).toBeVisible();
  const listMs = Date.now() - listStart;
  await page.keyboard.press("Escape");

  // Reopen: the picker renders only the rows in view.
  const openStart = Date.now();
  await fontPicker(page).click();
  await expect(page.getByRole("listbox", { name: "Fonts" })).toBeVisible();
  const openMs = Date.now() - openStart;
  const rendered = await page.getByRole("option").count();
  expect(rendered).toBeLessThan(40);

  const filterStart = Date.now();
  await page.getByRole("textbox", { name: "Search fonts" }).fill("family 1234");
  await expect(page.getByRole("option", { exact: true, name: "Test Family 1234" })).toBeVisible();
  const filterMs = Date.now() - filterStart;

  console.log(`installed fonts timing: list ${listMs}ms, open ${openMs}ms, filter ${filterMs}ms, rows rendered ${rendered}`);
  expect(openMs).toBeLessThan(500);
  expect(filterMs).toBeLessThan(500);
});

test("every installed face is listed with the weight its file declares", async ({ page }) => {
  const files: Record<string, string> = {
    "Avenir.ttc": "/System/Library/Fonts/Avenir.ttc",
    "HelveticaNeue.ttc": "/System/Library/Fonts/HelveticaNeue.ttc",
  };
  test.skip(!Object.values(files).every((path) => existsSync(path)), "needs macOS system fonts");
  // Chrome's FontData.blob() returns the font file; serve the real files.
  await page.exposeFunction("postaReadFontFile", (name: string) => readFileSync(files[name]!).toString("base64"));
  const faces = [
    ...["Light", "Book", "Roman", "Medium", "Heavy", "Black", "Oblique"].map((style) => ({ family: "Avenir", file: "Avenir.ttc", postscriptName: `Avenir-${style}`, style })),
    { family: "Helvetica Neue", file: "HelveticaNeue.ttc", postscriptName: "HelveticaNeue", style: "Regular" },
    { family: "Helvetica Neue", file: "HelveticaNeue.ttc", postscriptName: "HelveticaNeue-Bold", style: "Bold" },
    { family: "Helvetica Neue", file: "HelveticaNeue.ttc", postscriptName: "HelveticaNeue-CondensedBold", style: "Condensed Bold" },
    { family: "Helvetica Neue", file: "HelveticaNeue.ttc", postscriptName: "HelveticaNeue-UltraLight", style: "UltraLight" },
  ];
  await page.addInitScript((list) => {
    (window as unknown as { queryLocalFonts: () => Promise<unknown[]> }).queryLocalFonts = async () =>
      list.map((face) => ({
        ...face,
        blob: async () => {
          const base64 = await (window as unknown as { postaReadFontFile: (name: string) => Promise<string> }).postaReadFontFile(face.file);
          return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]);
        },
        fullName: `${face.family} ${face.style}`,
      }));
  }, faces);
  await openPosta(page);
  await setGuides(page, false);
  await addText(page);
  await typeIntoEditingBox(page, "Avenir weights");
  await fontPicker(page).click();
  await page.getByRole("button", { name: "Click here to use fonts installed on your machine" }).click();
  await page.getByRole("option", { exact: true, name: "Avenir" }).click();
  await textBoxes(page).first().click();

  // All seven faces, Book and Roman both kept, Black at its real weight 800.
  const weight = typography(page).getByRole("combobox", { name: "Weight" });
  await weight.click();
  for (const label of ["Light · 300", "Book · 400", "Roman · 400", "Medium · 500", "Black · 800", "Heavy · 900", "Oblique · 400"]) {
    await expect(page.getByRole("option", { exact: true, name: label })).toBeVisible();
  }
  await page.keyboard.press("Escape");

  // Condensed Bold is its own face, distinct from Bold.
  await fontPicker(page).click();
  await page.getByRole("textbox", { name: "Search fonts" }).fill("helvetica");
  await page.getByRole("textbox", { name: "Search fonts" }).press("Enter");
  await weight.click();
  await page.getByRole("option", { exact: true, name: "Bold · 700" }).click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe("missing");
  const bold = await settled(() => readSlideHash(page, 1));
  await weight.click();
  await page.getByRole("option", { exact: true, name: "Condensed Bold · 700" }).click();
  await expect.poll(() => readSlideHash(page, 1)).not.toBe(bold);
  await expect(weight).toContainText("Condensed Bold");
});

test("a browser that can't list installed fonts (Safari, Firefox) offers to upload the font files instead", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { queryLocalFonts?: unknown }).queryLocalFonts;
  });
  await openPosta(page);
  await addText(page);
  await typeIntoEditingBox(page, "Uploaded instead");
  await fontPicker(page).click();
  // On your machine offers the upload in place of reading installed fonts.
  await expect(page.getByRole("button", { name: "Click here to use fonts installed on your machine" })).toHaveCount(0);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload font files…" }).click();
  await (await chooser).setFiles(fixtures.fontVariable);
  // The uploaded font lands on the selected text box.
  await expect(fontPicker(page)).toContainText("inter");
});
