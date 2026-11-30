// Screenshots and a demo video for the Posta case study (docs/case-study/).
// Needs `npm run dev` on :3002. Then:
// CAPTURE_OUT=<folder> npx playwright test --config e2e/manual/case-study/playwright.config.ts capture
// The video is saved as frames/demo.mjpeg; encode it with Playwright's ffmpeg:
// ~/Library/Caches/ms-playwright/ffmpeg-1013/ffmpeg-mac -f image2pipe -framerate 30 -c:v mjpeg -i frames/demo.mjpeg -vf scale=1920:-2 -c:v libvpx-vp9 -crf 30 -b:v 0 posta-demo.webm
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";
import {
  addText, commitField, insertPanel, insertVector, selectionPanel, setSlideCount, slidesPanel, typeIntoEditingBox, uploadSlide,
} from "../../posta-test-helpers";

// Opt-in only, so `npm run test:e2e` (testDir e2e) skips it.
test.skip(!process.env.CAPTURE_OUT, "Set CAPTURE_OUT to a folder to record the case-study media.");

const out = process.env.CAPTURE_OUT ?? "";
const repo = process.cwd();
const wordmark = join(repo, "src/landing/assets/posta-wordmark.svg");
const posts = [1, 2, 3, 4].map((n) => join(repo, `src/landing/assets/posts/post-0${n}.jpg`));
const pause = (page: Page, ms = 700) => page.waitForTimeout(ms);

async function openEditor(page: Page, theme: "dark" | "light" = "dark"): Promise<void> {
  await page.addInitScript((t) => { try { localStorage.setItem("appearance.theme.v1", t); } catch { /* */ } }, theme);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/app/");
  await page.locator("[data-posta-canvas]").waitFor({ state: "attached" });
  const playing = page.getByRole("button", { name: "Pause playback", exact: true });
  if (await playing.isVisible()) await playing.click();
  await page.getByRole("button", { name: "Center canvas", exact: true }).click();
  await pause(page, 500);
}

async function expand(page: Page, section: string): Promise<void> {
  const button = page.getByRole("button", { exact: true, name: `Expand ${section} section` });
  if (await button.count()) await button.click();
}

async function collapse(page: Page, section: string): Promise<void> {
  const button = page.getByRole("button", { exact: true, name: `Collapse ${section} section` });
  if (await button.count()) await button.click();
}

async function pick(page: Page, combobox: Locator, option: string): Promise<void> {
  await combobox.click();
  await pause(page, 400);
  const byRole = page.getByRole("option", { name: option, exact: true });
  if (await byRole.count()) await byRole.first().click();
  else await page.getByText(option, { exact: true }).last().click();
  await pause(page, 400);
}

async function fields(page: Page, values: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(values)) {
    await commitField(page, selectionPanel(page), name, value);
    await pause(page, 250);
  }
}

async function hex(page: Page, label: string, value: string): Promise<void> {
  const input = page.getByRole("textbox", { exact: true, name: `${label} hex` });
  await input.fill(value);
  await input.press("Enter");
  await pause(page, 300);
}

async function deselect(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await page.mouse.click(420, 170);
  await pause(page, 300);
}

async function shot(page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }): Promise<void> {
  await pause(page, 500);
  await page.screenshot({ path: join(out, `${name}.png`), clip });
}

/** Box around the visible slides, padded, for tighter crops. */
async function slidesBox(page: Page, pad = 48) {
  const boxes = (await page.locator("[data-posta-slide] [data-posta-editor]").evaluateAll((els) =>
    els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })));
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad - 24);
  const right = Math.max(...boxes.map((b) => b.x + b.w)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.h)) + pad;
  return { x, y, width: right - x, height: bottom - y };
}

/** Records the page at full resolution through the DevTools screencast. */
async function startRecording(page: Page): Promise<() => Promise<void>> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const frames: { data: Buffer; t: number }[] = [];
  cdp.on("Page.screencastFrame", (frame) => {
    frames.push({ data: Buffer.from(frame.data, "base64"), t: frame.metadata.timestamp ?? Date.now() / 1000 });
    void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 3200, maxHeight: 2000, everyNthFrame: 1 });
  return async () => {
    await page.waitForTimeout(1200);
    await cdp.send("Page.stopScreencast");
    const fps = 30, start = frames[0]!.t, end = frames.at(-1)!.t + 1;
    const dir = join(out, "frames");
    rmSync(dir, { force: true, recursive: true });
    mkdirSync(dir, { recursive: true });
    const sequence: Buffer[] = [];
    let i = 0;
    for (let t = start; t < end; t += 1 / fps) {
      while (i + 1 < frames.length && frames[i + 1]!.t <= t) i += 1;
      sequence.push(frames[i]!.data);
    }
    // Encoded afterwards with Playwright's ffmpeg (see encode step).
    writeFileSync(join(dir, "demo.mjpeg"), Buffer.concat(sequence));
    writeFileSync(join(dir, "count.txt"), `${frames.length} frames, ${sequence.length} output frames`);
  };
}

test("reel: build a branded slide, with video", async ({ page }) => {
  test.setTimeout(300_000);
  await openEditor(page);
  await shot(page, "01-empty-editor");
  const stop = await startRecording(page);
  await pause(page, 1200);

  // Background.
  await expand(page, "Slides");
  await pause(page);
  await page.getByRole("switch", { name: "Instagram guides" }).setChecked(false);
  await pause(page, 500);
  await hex(page, "Slide 1 background", "#F04E23");
  await pause(page);
  await collapse(page, "Slides");

  // Headline.
  await addText(page);
  await pause(page, 400);
  const editor = page.locator("[data-text-box-id] [role=textbox]");
  await expect(editor).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("NEW", { delay: 90 });
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("DROP", { delay: 90 });
  await page.keyboard.press("Escape");
  await pause(page);
  await pick(page, selectionPanel(page).getByRole("combobox", { name: "Font" }), "Standard");
  await pick(page, selectionPanel(page).getByRole("combobox", { name: "Weight" }), "Bold");
  await fields(page, { "Font size": "250", "Line height": "92%" });
  await hex(page, "Color", "#111111");
  await fields(page, { X: "96", Y: "420", Width: "900" });
  await pause(page);

  // Circle.
  await insertVector(page, "Shapes", "Ellipse");
  await page.keyboard.press("Escape");
  await pause(page, 500);
  await fields(page, { Width: "360", Height: "360", X: "560", Y: "990" });
  await hex(page, "Color", "#F2EEE6");
  await pause(page);

  // Logo from the brand kit.
  await insertPanel(page).getByRole("button", { exact: true, name: "Brand: logo and fonts" }).click();
  await pause(page);
  await page.locator("input[data-posta-logo-input]").setInputFiles(wordmark);
  await pause(page, 1000);
  await page.getByRole("button", { name: /^Add posta-wordmark\.svg/u }).click();
  await page.keyboard.press("Escape");
  await pause(page, 500);
  await fields(page, { Width: "230", X: "96", Y: "270" });
  await pause(page);

  // Date line.
  await addText(page);
  await pause(page, 300);
  await typeIntoEditingBox(page, "Friday, 10 am");
  await pick(page, selectionPanel(page).getByRole("combobox", { name: "Font" }), "Standard");
  await fields(page, { "Font size": "56" });
  await hex(page, "Color", "#111111");
  await fields(page, { X: "96", Y: "1390" });
  await pause(page, 1000);

  // Finished slide, then the export menu.
  await deselect(page);
  await pause(page, 1500);
  await page.getByRole("button", { name: "Export as…" }).click();
  await pause(page, 1800);
  await page.keyboard.press("Escape");
  await pause(page, 800);
  await stop();

  // Stills of the finished slide.
  await deselect(page);
  await shot(page, "02-finished-slide");
  await shot(page, "02b-finished-slide-crop", await slidesBox(page, 72));

  await page.locator("[data-text-box-id]").first().click();
  await shot(page, "03-text-selected-layers");

  await pick(page, selectionPanel(page).getByRole("combobox", { name: "Font" }), "Standard").catch(() => undefined);
  await selectionPanel(page).getByRole("combobox", { name: "Font" }).click();
  await shot(page, "04-font-tray");
  await page.keyboard.press("Escape");

  await deselect(page);
  await expand(page, "Slides");
  await page.getByRole("switch", { name: "Instagram guides" }).setChecked(true);
  await collapse(page, "Slides");
  await deselect(page);
  await shot(page, "05-instagram-guides", await slidesBox(page, 72));

  await page.getByRole("button", { name: "Export as…" }).click();
  await shot(page, "06-export-menu");
  await page.keyboard.press("Escape");

  const fileMenu = page.getByRole("button", { name: /File menu|Untitled/u }).first();
  await fileMenu.click();
  await shot(page, "07-file-menu-storage");
  await page.keyboard.press("Escape");
});

test("carousel: four slides from real posts", async ({ page }) => {
  await openEditor(page);
  await expand(page, "Slides");
  await slidesPanel(page).getByRole("button", { exact: true, name: "Carousel" }).click();
  await setSlideCount(page, 4);
  for (const [i, file] of posts.entries()) {
    await uploadSlide(page, i + 1, file);
    await pause(page, 300);
    await fields(page, { X: "0", Y: "0", Width: "1080", Height: "1350" });
  }
  await page.getByRole("switch", { name: "Instagram guides" }).setChecked(false);
  await collapse(page, "Slides");
  await deselect(page);
  // Fit the row of four left of the panel.
  const panel = (await page.locator("[data-toolcraft-controls-panel-shell]").boundingBox())!;
  for (let n = 0; n < 8; n += 1) {
    const box = await slidesBox(page, 0);
    if (box.width < panel.x - 240 && box.x > 40) break;
    if (box.width >= panel.x - 240) await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    const after = await slidesBox(page, 0);
    await page.mouse.move(panel.x / 2, 500);
    await page.mouse.wheel(after.x + after.width / 2 - panel.x / 2, after.y + after.height / 2 - 520);
    await pause(page, 300);
  }
  await shot(page, "08-carousel");
  await shot(page, "08b-carousel-crop", await slidesBox(page, 56));

  // Delete question on a slide with content.
  await page.getByText("Slide 2", { exact: true }).click();
  await pause(page, 300);
  await page.keyboard.press("Delete");
  await shot(page, "09-delete-dialog");
  await page.keyboard.press("Escape");
});

test("homepage: light and dark", async ({ browser }) => {
  for (const theme of ["light", "dark"] as const) {
    const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    await page.addInitScript((t) => localStorage.setItem("appearance.theme.v1", t), theme);
    await page.goto("http://localhost:3002/");
    await page.waitForTimeout(3500);
    await page.screenshot({ path: join(out, `10-homepage-${theme}.png`) });
    await context.close();
  }
});

test("phone: homepage and editor", async ({ browser }) => {
  const context = await browser.newContext({ deviceScaleFactor: 3, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("appearance.theme.v1", "light"));
  await page.goto("http://localhost:3002/");
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, "11-phone-homepage.png") });
  await page.goto("http://localhost:3002/app/");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, "12-phone-editor.png") });
  await context.close();
});
