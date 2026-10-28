import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type Download, type Locator, type Page } from "@playwright/test";

export const postaCanvas = "[data-posta-canvas]";

export const fixtures = {
  // A variable WOFF2 (family read from the file name) and a static TTF (read from its tables).
  fontVariable: join(process.cwd(), "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"),
  fontTtf: "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf",
  clip: join(process.cwd(), "e2e/fixtures/posta-clip-h264.mp4"),
  clipHevc: join(process.cwd(), "e2e/fixtures/posta-clip-hevc.mov"),
  clipRotated: join(process.cwd(), "e2e/fixtures/posta-clip-rotated.mp4"),
  // Fragmented MP4 (moof boxes), like most downloads and screen recordings.
  clipFragmented: join(process.cwd(), "e2e/fixtures/posta-clip-fragmented.mp4"),
  logo: join(process.cwd(), "e2e/fixtures/posta-logo.svg"),
  logo2: join(process.cwd(), "e2e/fixtures/posta-logo-2.svg"),
  customSvg: join(process.cwd(), "e2e/fixtures/custom-shape.svg"),
  photo: join(process.cwd(), "e2e/fixtures/posta-photo.png"),
} as const;

export const field = (page: Page, target: string): Locator =>
  page.locator(`[data-toolcraft-control-target="${target}"]`);

export const workspaceKey = "toolcraft:posta:state:v2";

/** The saved workspace's JSON, from IndexedDB (src/posta/workspace-storage.ts); "" when none. */
export function readSavedWorkspace(page: Page): Promise<string> {
  return page.evaluate(async (key) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("posta-workspace", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("workspace");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<string>((resolve, reject) => {
        const request = db.transaction("workspace").objectStore("workspace").get(key);
        request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : "");
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }, workspaceKey);
}

/**
 * Replaces the saved workspace (`null` removes it), as another tab would: the
 * open page hears of it and stops saving over it. Reload to open it.
 */
export async function writeSavedWorkspace(page: Page, json: string | null): Promise<void> {
  // A save the page has started could otherwise land after this write.
  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toHaveAttribute("data-toolcraft-persistence-status", "success");
  await page.evaluate(async ({ json, key }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("posta-workspace", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("workspace");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("workspace", "readwrite");
        const store = transaction.objectStore("workspace");
        if (json === null) store.delete(key);
        else store.put(json, key);
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
    const channel = new BroadcastChannel("posta-workspace");
    channel.postMessage({ key, value: json });
    channel.close();
  }, { json, key: workspaceKey });
}

/** Rewrites the saved workspace with `edit`, as an older version might have saved it. Reload to open it. */
export async function editSavedWorkspace(page: Page, edit: (workspace: { state: { canvas: Record<string, unknown>; timeline: Record<string, unknown>; values: Record<string, unknown> } }) => void): Promise<void> {
  const workspace = JSON.parse(await readSavedWorkspace(page));
  edit(workspace);
  await writeSavedWorkspace(page, JSON.stringify(workspace));
}

const leavingAllowed = new WeakSet<Page>();
/**
 * Posta asks before a tab closes or reloads with an edit not yet saved; tests
 * that reload right after an edit leave anyway. Other dialogs are dismissed,
 * as Playwright does by default.
 */
export function allowLeavingPage(page: Page): void {
  if (leavingAllowed.has(page)) return;
  leavingAllowed.add(page);
  page.on("dialog", (dialog) => void (dialog.type() === "beforeunload" ? dialog.accept() : dialog.dismiss()));
}

/**
 * Posta opens with every section but Insert collapsed; tests open them all.
 * Waits for that collapse first, so it can't land after the expanding.
 */
export async function expandSections(page: Page): Promise<void> {
  const panel = page.locator("[data-toolcraft-controls-panel-shell]");
  await expect(panel.getByRole("button", { exact: true, name: "Expand Slides section" })).toBeVisible();
  const collapsed = panel.getByRole("button", { name: /^Expand .+ section$/u });
  while (await collapsed.count()) await collapsed.first().click();
}

/** Reloads Posta and opens every section again, like openPosta. */
export async function reloadPosta(page: Page): Promise<void> {
  await page.reload();
  await page.locator(postaCanvas).waitFor({ state: "attached" });
  await expandSections(page);
}

export async function openPosta(page: Page): Promise<void> {
  allowLeavingPage(page);
  await installPostaProbes(page);
  await page.goto("/app/");
  await page.locator(postaCanvas).waitFor({ state: "attached" });
  const pause = page.getByRole("button", { name: "Pause playback", exact: true });
  if (await pause.isVisible()) await pause.click();
  await expandSections(page);
  // Fit the whole 1080x1920 slide inside the viewport.
  for (let i = 0; i < 6; i += 1) {
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  }
  await page.getByRole("button", { name: "Center canvas", exact: true }).click();
}

export const slideEditor = (page: Page, number: number): Locator => page.locator(`[data-posta-slide="${number}"] [data-posta-editor]`);

/**
 * Zooms out until slide `number` is wholly on screen, clear of the controls
 * panel on the right, as a person would: adding slides leaves the view where
 * it was, so new slides can start off screen.
 */
export async function revealSlide(page: Page, number: number): Promise<{ height: number; width: number; x: number; y: number }> {
  const viewport = page.viewportSize()!;
  const panel = await page.locator("[data-toolcraft-controls-panel-shell]").boundingBox();
  const right = (panel?.x ?? viewport.width) - 8;
  type Box = { height: number; width: number; x: number; y: number };
  const visible = (box: Box | null): box is Box =>
    box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= right && box.y + box.height <= viewport.height;
  let box = await slideEditor(page, number).boundingBox();
  for (let i = 0; i < 6 && !visible(box); i += 1) {
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    box = await slideEditor(page, number).boundingBox();
  }
  // At the smallest zoom, scroll the canvas sideways, as a trackpad would.
  for (let i = 0; i < 10 && box && !visible(box); i += 1) {
    const dx = box.x + box.width > right ? box.x + box.width - right + 24 : box.x < 0 ? box.x - 24 : 0;
    const dy = box.y + box.height > viewport.height ? box.y + box.height - viewport.height + 24 : box.y < 0 ? box.y - 24 : 0;
    await page.mouse.move(Math.max(40, right / 2), viewport.height / 2);
    await page.mouse.wheel(dx, dy);
    await expect.poll(async () => JSON.stringify(await slideEditor(page, number).boundingBox())).not.toBe(JSON.stringify(box));
    box = await slideEditor(page, number).boundingBox();
  }
  if (!visible(box)) throw new Error(`Slide ${number} is not on screen.`);
  return box;
}

/** Clicks an empty corner of slide `number` to select it (or its media). */
export async function selectSlide(page: Page, number: number): Promise<void> {
  const box = await revealSlide(page, number);
  await page.mouse.click(box.x + 6, box.y + 6);
  // Selection shows the slide, or a 0.1.1.0-style photo/video that fills it.
  await expect(page.locator(`[data-posta-selected-slide="${number}"], [data-posta-media="${number}"]`).first()).toBeAttached();
  const mediaFrame = page.locator(`[data-posta-slide="${number}"] [data-posta-media-frame]`).last();
  if (await mediaFrame.count()) await mediaFrame.click();
}

/** Selects slide `number` and uploads the file with Insert > Media. */
export async function uploadSlide(page: Page, number: number, path: string): Promise<void> {
  if ((await page.locator("[data-posta-slide]").count()) < number) await setSlideCount(page, number);
  await selectSlide(page, number);
  await page.locator("input[data-posta-media-input]").setInputFiles(path);
  // Videos are opened and decoded once before they are added.
  await expect(mediaPanel(page)).toContainText(path.split("/").pop()!, { timeout: 15_000 });
  await page.getByRole("button", { name: "Close media library" }).click();
}

export const mediaPanel = (page: Page): Locator => page.locator("[data-posta-media]");
export const slidesPanel = (page: Page): Locator => page.locator("[data-posta-slides]");
export const insertPanel = (page: Page): Locator => page.locator("[data-posta-insert]");
// The Selection section: header, Position & size, Text, Media and Color.
export const selectionPanel = (page: Page): Locator =>
  page.locator('[data-toolcraft-controls-section-anchor="toolcraft-controls-section-selection"]');

/** Insert > Text: adds a text box to the selected slide and starts typing. */
export async function addText(page: Page): Promise<void> {
  await insertPanel(page).getByRole("button", { exact: true, name: "Add text" }).click();
}

/** Insert > Shapes or Icons: opens the popover and inserts one (e.g. "Rectangle", "Heart"). */
export async function insertVector(page: Page, group: "Shapes" | "Icons", label: string): Promise<void> {
  await insertPanel(page).getByRole("button", { exact: true, name: group }).click();
  await page.getByRole("button", { exact: true, name: `Insert ${label}` }).click();
}

/** Insert > Brand: opens the logo and fonts popover. */
export async function openBrand(page: Page): Promise<Locator> {
  await insertPanel(page).getByRole("button", { exact: true, name: "Brand: logo and fonts" }).click();
  const brand = page.locator("[data-posta-brand]");
  await expect(brand).toBeVisible();
  return brand;
}

/** Uploads logo files through Brand's file input. */
export async function uploadLogo(page: Page, path: string | string[]): Promise<void> {
  await page.locator("input[data-posta-logo-input]").setInputFiles(path);
}

/** Insert > Brand: clicks a logo file's tile, adding it to the selected slide. */
export async function addLogo(page: Page, fileName = "posta-logo.svg"): Promise<void> {
  const brand = await openBrand(page);
  await brand.getByRole("button", { name: new RegExp(`^Add ${fileName.replace(".", "\\.")}`, "u") }).click();
  await page.keyboard.press("Escape");
}

/**
 * Stands in for the Iconify API (no network in tests): searches return
 * Phosphor hearts, and every icon is a currentColor square.
 */
export async function mockIconify(page: Page): Promise<string[]> {
  const requests: string[] = [];
  await page.route(/^https:\/\/api\.(iconify\.design|simplesvg\.com|unisvg\.com)\//u, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    if (url.pathname === "/search") {
      await route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        json: {
          // Phosphor answers with every style of each icon.
          collections: { ph: { license: { title: "MIT" }, name: "Phosphor", palette: false } },
          icons: ["ph:heart", "ph:heart-bold", "ph:heart-fill", "ph:heartbeat", "ph:heartbeat-duotone"],
          limit: 64,
          total: 3,
        },
      });
      return;
    }
    await route.fulfill({
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h20v20H2z"/></svg>',
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  return requests;
}

export async function openMediaLibrary(page: Page): Promise<void> {
  await insertPanel(page).getByRole("button", { name: /Uploaded media/ }).click();
}

export async function setSlideCount(page: Page, count: number): Promise<void> {
  const input = slidesPanel(page).getByRole("textbox", { exact: true, name: "Number of slides" });
  await input.fill(String(count));
  await input.press("Enter");
  await expect(page.locator("[data-posta-slide]")).toHaveCount(count);
  await revealSlide(page, count);
}

export async function chooseFormat(page: Page, label: "Reel" | "Story" | "Carousel"): Promise<void> {
  const format = slidesPanel(page).getByRole("radio", { exact: true, name: label }).or(slidesPanel(page).getByRole("button", { exact: true, name: label }));
  await format.first().click();
}

export async function uploadToTarget(page: Page, target: string, path: string): Promise<void> {
  await field(page, target).locator('input[type="file"]').setInputFiles(path);
}

export async function waitForCanvasContent(page: Page): Promise<void> {
  await page.waitForFunction((selector) => {
    const canvas = document.querySelector<HTMLCanvasElement>(selector);
    if (!canvas || canvas.width < 50) return false;
    const probe = new OffscreenCanvas(16, 16);
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 200) opaque += 1;
    return opaque > 128;
  }, postaCanvas);
}

export async function setNumber(page: Page, target: string, value: number): Promise<void> {
  const control = field(page, target);
  const edit = control.getByRole("button", { name: /^Edit .* value$/u });
  // Slider numeric editors are portaled; count before clicking, because the
  // edit button is replaced by the editor while it is open.
  const hasEditor = (await edit.count()) > 0;
  if (hasEditor) await edit.first().click();
  const input = hasEditor
    ? page.getByRole("textbox", { name: / value$/u }).filter({ visible: true }).first()
    : control.locator("input").filter({ visible: true }).first();
  await input.fill(String(value));
  await input.press("Enter");
}

export async function setChoice(page: Page, target: string, label: string): Promise<void> {
  await field(page, target).getByRole("combobox").click();
  await page.getByRole("option", { exact: true, name: label }).click();
}

export async function editTimelineDuration(page: Page, seconds: number): Promise<void> {
  const timeline = page.getByRole("switch", { exact: true, name: "Timeline" });
  if (!(await timeline.isChecked())) await timeline.check();
  await page.getByRole("button", { name: "Edit timeline duration" }).click();
  const editor = page.getByRole("textbox", { name: "timeline duration" });
  await editor.fill(String(seconds));
  await editor.press("Enter");
  await expect(page.getByRole("slider", { name: "Playback position" })).toHaveAttribute(
    "aria-valuemax",
    String(seconds),
  );
}

/** The elements selected on the canvas, as Layers names them (it marks them pressed). */
export function selectedLayers(page: Page): Locator {
  return page.locator("[data-posta-layer-name][aria-pressed='true']");
}

/** Opens the footer's Export as menu and returns its items. */
export async function openExportMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { exact: true, name: "Export as ..." }).click();
  const items = page.getByRole("menuitem");
  await expect(items.first()).toBeVisible();
  return items;
}

/** Runs one of the footer's exports from its Export as menu. */
export async function exportFromFooter(page: Page, name: string | RegExp): Promise<void> {
  await openExportMenu(page);
  await page.getByRole("menuitem", typeof name === "string" ? { exact: true, name } : { name }).click();
}

export async function downloadImage(page: Page): Promise<Download> {
  const pending = page.waitForEvent("download");
  await exportFromFooter(page, /^(PNG|JPG|JPEG)$/u);
  return pending;
}

export async function downloadVideo(page: Page): Promise<Download> {
  const pending = page.waitForEvent("download");
  await exportFromFooter(page, /^(MP4|WebM)$/u);
  return pending;
}

export function readFixture(path: string): Buffer {
  return readFileSync(path);
}

// Installs read-only page helpers used by session.observe readers, which run
// inside the page and cannot take arguments.
export async function installPostaProbes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scratch = new OffscreenCanvas(64, 80);
    const context = scratch.getContext("2d", { willReadFrequently: true })!;
    (window as unknown as { __posta: unknown }).__posta = {
      canvasHash(): string {
        const canvas = document.querySelector<HTMLCanvasElement>("[data-posta-canvas]");
        if (!canvas || canvas.width === 0) return "missing";
        context.clearRect(0, 0, 64, 80);
        context.drawImage(canvas, 0, 0, 64, 80);
        const pixels = context.getImageData(0, 0, 64, 80).data;
        let hash = 2166136261;
        for (const value of pixels) hash = Math.imul(hash ^ value, 16777619);
        return (hash >>> 0).toString(16);
      },
      files(target: string): string[] {
        const field = document.querySelector(`[data-toolcraft-control-target="${target}"]`);
        return [...(field?.querySelectorAll('[data-slot="file-upload-file-item"]') ?? [])].map(
          (item) => item.textContent?.trim() ?? "",
        );
      },
    };
  });
}

export type PostaProbes = { canvasHash(): string; files(target: string): string[] };

export async function readCanvasHash(page: Page): Promise<string> {
  return page.evaluate(() => (window as unknown as { __posta: PostaProbes }).__posta.canvasHash());
}

/**
 * Reads `read` until it returns the same value `samples` times in a row
 * (150 ms apart), then returns that value. For things that change for a
 * moment and then hold still: a redraw, a smooth scroll.
 */
export async function settled<T>(read: () => Promise<T>, { samples = 2, timeout = 6_000 } = {}): Promise<T> {
  let last: T | undefined;
  let streak = 0;
  await expect
    .poll(async () => {
      const current = await read();
      streak = streak > 0 && JSON.stringify(current) === JSON.stringify(last) ? streak + 1 : 1;
      last = current;
      return streak;
    }, { intervals: [150], message: "value did not settle", timeout })
    .toBeGreaterThanOrEqual(samples);
  return last!;
}

// Waits until the canvas hash stops changing, then returns it.
export async function settledCanvasHash(page: Page): Promise<string> {
  return settled(async () => {
    const hash = await readCanvasHash(page);
    // "missing" never counts as settled.
    return hash === "missing" ? `missing-${Math.random()}` : hash;
  });
}

/**
 * A new selection scrolls the panel to the Selection section, shortly after
 * and smoothly (SelectionRevealHost); waits until the section holds still.
 */
export async function waitForSelectionReveal(page: Page): Promise<void> {
  await settled(async () => (await selectionPanel(page).boundingBox())?.y ?? null, { samples: 3 });
}

// Hashes the slide's pixels without scaling them (Safari can scale the same
// pixels to slightly different results from one call to the next), sampled
// on a fixed grid so a zoom that changes the preview's resolution doesn't
// change the hash of an unchanged slide.
export async function readSlideHash(page: Page, number: number): Promise<string> {
  return page.evaluate((n) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`[data-posta-slide="${n}"] canvas`);
    if (!canvas || canvas.width === 0) return "missing";
    const probe = new OffscreenCanvas(canvas.width, canvas.height);
    const ctx = probe.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(canvas, 0, 0);
    const pixels = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
    // A 270 × 480 grid of points, each read as is (no scaling), so the same
    // picture hashes the same at any preview resolution.
    const columns = 270;
    const rows = 480;
    let hash = 2166136261;
    for (let row = 0; row < rows; row += 1) {
      const y = Math.floor(((row + 0.5) * canvas.height) / rows);
      for (let column = 0; column < columns; column += 1) {
        const x = Math.floor(((column + 0.5) * canvas.width) / columns);
        hash = Math.imul(hash ^ pixels[y * canvas.width + x]!, 16777619);
      }
    }
    return (hash >>> 0).toString(16);
  }, number);
}

export async function setItemNumber(page: Page, label: string, value: number): Promise<void> {
  await page.getByRole("button", { name: `Edit ${label} value` }).first().click();
  const input = page.getByRole("textbox", { name: / value$/u }).filter({ visible: true }).first();
  await input.fill(String(value));
  await input.press("Enter");
}

export async function setGuides(page: Page, on: boolean): Promise<void> {
  await field(page, "slides.guides").getByRole("switch").setChecked(on);
}

// Drags a schema slider with a real pointer and runs `during` while held.
export async function dragSlider(
  page: Page,
  slider: Locator,
  during?: () => Promise<void>,
  distance = 60,
): Promise<void> {
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error("Slider is not visible.");
  const before = await slider.getAttribute("aria-valuenow");
  const min = Number((await slider.getAttribute("aria-valuemin")) ?? (await slider.getAttribute("min")) ?? 0);
  const max = Number((await slider.getAttribute("aria-valuemax")) ?? (await slider.getAttribute("max")) ?? 1);
  const direction = Number(before) > (min + max) / 2 ? -1 : 1;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(box.x + box.width / 2 + direction * distance, box.y + box.height / 2, { steps: 8 });
    await expect(slider).not.toHaveAttribute("aria-valuenow", before ?? "");
    await during?.();
  } finally {
    await page.mouse.up();
  }
}

export async function setHex(page: Page, label: string, hex: string): Promise<void> {
  const input = page.getByRole("textbox", { exact: true, name: `${label} hex` });
  await input.fill(hex);
  await input.press("Enter");
}

// Polls until the canvas differs from `previous` and then holds still.
export async function nextSettledCanvasHash(page: Page, previous: string): Promise<string> {
  await expect.poll(() => readCanvasHash(page), { timeout: 10_000 }).not.toBe(previous);
  return settledCanvasHash(page);
}

// Text and position controls both live in Selection now.
export const typography = selectionPanel;
export const movement = selectionPanel;
export const textBoxes = (page: Page): Locator => page.locator("[data-text-box-id]");

export async function uploadFont(page: Page, path: string): Promise<void> {
  await page.locator("input[data-posta-font-input]").setInputFiles(path);
}

/** Types into the text box that is being edited and leaves edit mode. */
export async function typeIntoEditingBox(page: Page, text: string): Promise<void> {
  const editor = page.locator("[data-text-box-id] [role=textbox]");
  await expect(editor).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
}

export async function commitField(page: Page, scope: Locator, name: string, value: string): Promise<void> {
  const input = scope.getByRole("textbox", { exact: true, name });
  await input.fill(value);
  await input.press("Enter");
}

/** Counts the image frames in a GIF file. */
export function gifFrameCount(bytes: Buffer): number {
  let offset = 13 + ((bytes[10]! & 128) ? 3 * (2 ** ((bytes[10]! & 7) + 1)) : 0), frames = 0;
  const skipBlocks = () => { while (bytes[offset]) offset += bytes[offset]! + 1; offset++; };
  while (offset < bytes.length && bytes[offset] !== 0x3b) {
    const marker = bytes[offset++];
    if (marker === 0x21) { offset++; skipBlocks(); }
    else if (marker === 0x2c) {
      frames++; const packed = bytes[offset + 8]!; offset += 9;
      if (packed & 128) offset += 3 * (2 ** ((packed & 7) + 1));
      offset++; skipBlocks();
    } else throw new Error(`Unexpected GIF block ${marker}`);
  }
  return frames;
}
