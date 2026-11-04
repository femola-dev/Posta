import { expect, test } from "@playwright/test";

// The landing page (index.html) at /; the editor is at /app/.
test("the landing page shows the wordmark and ring, and Get Started opens the editor", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.install({ time: 0 });
  await page.goto("/");

  await expect(page.getByRole("img", { name: "Posta" })).toBeVisible();
  await expect(page.locator(".landing-ring li")).toHaveCount(24);

  // The ring turns, and the wordmark melts all the time, more while pointed at.
  const ring = page.locator(".landing-ring");
  const blurAmount = () => page.locator("#landing-goo-blur").evaluate((blur) => Number(blur.getAttribute("stdDeviation")));
  await page.mouse.move(10, 10);
  await page.clock.runFor(500);
  await expect(page.locator(".landing-goo")).toHaveAttribute("filter", "url(#landing-goo)");
  const restBlur = await blurAmount();
  expect(restBlur).toBeGreaterThan(0);
  const before = await ring.evaluate((element) => element.style.transform);
  await page.locator(".landing-wordmark").hover();
  await page.clock.runFor(2_000);
  expect(await ring.evaluate((element) => element.style.transform)).not.toBe(before);
  expect(await blurAmount()).toBeGreaterThan(restBlur);
  await page.mouse.move(10, 10);
  await page.clock.runFor(5_000);
  expect(await blurAmount()).toBeCloseTo(restBlur, 1);

  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page).toHaveURL(/\/app\/$/u);
  await expect(page.locator("[data-posta-canvas]")).toBeAttached({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("gooey controls update live, persist, reset and keep the original lettering protected", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  const panel = page.locator(".goo-panel");
  await expect(panel).toHaveAttribute("open", "");
  await panel.getByRole("button", { name: "Bold", exact: true }).click();
  const amount = panel.getByRole("slider", { name: /^Amount/u });
  await expect(amount).toHaveValue("100");
  await page.locator(".landing-wordmark").hover();
  await page.clock.runFor(3_000);
  expect(await page.locator("#landing-goo-blur").evaluate((node) => Number(node.getAttribute("stdDeviation")))).toBeLessThanOrEqual(6.5);
  await expect(page.locator(".landing-wordmark-core")).not.toHaveAttribute("filter");
  await expect(page.locator('.landing-wordmark image[href*="posta-counters"]')).toBeVisible();
  await amount.focus(); await amount.press("Home");
  await page.clock.runFor(100);
  await expect(page.locator(".landing-goo")).not.toHaveAttribute("filter");
  await page.reload();
  await expect(amount).toHaveValue("0");
  await panel.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(amount).toHaveValue("100");
  await expect(panel.getByRole("slider", { name: /^Cleanness/u })).toHaveValue("77");
  await expect(panel.getByRole("button", { name: "Liquid", exact: true })).toHaveAttribute("aria-pressed", "true");
  await amount.press("Escape");
  await expect(panel).not.toHaveAttribute("open");
});

test("the landing page fits a phone and holds still for reduced motion", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { height: 844, width: 390 } });
  await page.clock.install({ time: 0 });
  await page.goto("/");
  await expect(page.getByRole("img", { name: "Posta" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // No text on the page can be highlighted.
  await page.keyboard.press("ControlOrMeta+a");
  expect(await page.evaluate(() => getSelection()?.toString() ?? "")).toBe("");

  await page.clock.runFor(4_000);
  expect(await page.locator(".landing-ring").evaluate((element) => element.style.transform)).toBe("");
  await expect(page.locator(".landing-goo")).not.toHaveAttribute("filter");
  await expect(page.locator(".landing-wordmark-surface")).not.toHaveAttribute("filter");
  await page.close();
});

test("letter outlines flow with zero blobs and their intensity can be switched off", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  const count = page.getByRole("slider", { name: /^Number of blobs/u });
  await count.focus(); await count.press("Home");
  await page.clock.runFor(100);
  expect(await page.locator(".landing-blob").evaluateAll((nodes) => nodes.every((node) => node.getAttribute("r") === "0"))).toBe(true);
  const surface = page.locator(".landing-wordmark-surface");
  await expect(surface).toHaveAttribute("filter", "url(#landing-liquid-edge)");
  const field = page.locator("#landing-flow-offset");
  const before = await field.getAttribute("dx");
  await page.clock.runFor(2_000);
  expect(await field.getAttribute("dx")).not.toBe(before);
  const intensity = page.getByRole("slider", { name: /^Outline intensity/u });
  await intensity.focus(); await intensity.press("Home");
  await page.clock.runFor(100);
  await expect(surface).not.toHaveAttribute("filter");
  await intensity.press("End"); await count.focus(); await count.press("End");
  await page.clock.runFor(100);
  expect(await page.locator(".landing-blob").evaluateAll((nodes) => nodes.filter((node) => Number(node.getAttribute("r")) > 0).length)).toBe(12);
  expect(await page.locator("#landing-frame-displacement").evaluate((node) => Number(node.getAttribute("scale")))).toBeLessThanOrEqual(24);
  await page.reload();
  await expect(count).toHaveValue("12");
  await expect(intensity).toHaveValue("100");
});

test("the landing page never scrolls; the wheel spins the ring with the scroll", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  const angle = () =>
    page.locator(".landing-ring").evaluate((ring) => Number(/rotate\(([-\d.]+)deg\)/u.exec(ring.style.transform)?.[1] ?? 0));
  // The change in angle over `ms`, unwrapped across 0°/360°.
  const turnOver = async (ms: number) => {
    const before = await angle();
    await page.clock.runFor(ms);
    return ((((await angle()) - before) % 360) + 540) % 360 - 180;
  };
  await page.mouse.move(960, 300);
  await page.clock.runFor(200);
  const drift = await turnOver(1_000);
  expect(drift).toBeGreaterThan(0);

  // Down: on, faster than the drift. The page itself stays put.
  await page.mouse.wheel(0, 600);
  expect(await turnOver(500)).toBeGreaterThan(drift * 3);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(await page.evaluate(() => window.innerHeight));

  // Up: back the other way, and it keeps drifting that way afterwards.
  await page.mouse.wheel(0, -600);
  expect(await turnOver(500)).toBeLessThan(-drift * 3);
  await page.clock.runFor(5_000);
  expect(await turnOver(1_000)).toBeLessThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("an old /builds/… link that falls back to the landing page opens the current editor", async ({ page }) => {
  // The deployed site keeps no frozen copies; Get Started is absolute too.
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get Started" })).toHaveAttribute("href", "/app/");
  await page.goto("/builds/v0.0.0.1/");
  await expect(page).toHaveURL(/\/app\/$/u);
});

test("the melt repaints at most 30 times a second and leaves unchanged filter settings alone", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  await page.clock.runFor(500);
  await page.evaluate(() => {
    const counts = ((window as unknown as { meltWrites: Record<string, number> }).meltWrites = { flow: 0, threshold: 0 });
    new MutationObserver((records) => (counts.flow += records.length)).observe(document.querySelector("#landing-flow-offset")!, { attributeFilter: ["dx"] });
    new MutationObserver((records) => (counts.threshold += records.length)).observe(document.querySelector("#landing-edge-threshold")!, { attributes: true });
  });
  await page.clock.runFor(1_000);
  const writes = await page.evaluate(() => (window as unknown as { meltWrites: Record<string, number> }).meltWrites);
  expect(writes.flow).toBeGreaterThan(15);
  // Playwright's clock runs frames every 16 ms, so every second frame (up to
  // 32 a second, by phase) is due; 60 would mean every frame.
  expect(writes.flow).toBeLessThanOrEqual(32);
  expect(writes.threshold).toBe(0);
});

test("on a phone, the editor names Posta, links back and shares or copies its link", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const calls: unknown[] = ((window as unknown as { shared: unknown[] }).shared = []);
    Object.defineProperty(navigator, "share", { configurable: true, value: async (data: unknown) => { calls.push(data); } });
  });
  await page.goto("/app/");
  const notice = page.getByRole("dialog", { name: "Desktop app required" });
  await expect(notice).toContainText("Posta");
  await expect(notice).toContainText("needs a computer");
  await expect(notice.getByRole("link", { name: "Back to Posta" })).toHaveAttribute("href", "/");
  await notice.getByRole("button", { name: "Share link" }).click();
  expect(await page.evaluate(() => (window as unknown as { shared: { url: string }[] }).shared.map((data) => new URL(data.url).pathname))).toEqual(["/app/"]);

  // Without the share sheet the button copies the link instead.
  const copying = await context.newPage();
  await copying.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } });
  });
  await copying.goto("/app/");
  await copying.getByRole("button", { name: "Copy link" }).click();
  await expect(copying.getByRole("status")).toHaveText("Link copied. Open it on your computer.");
  expect(await copying.evaluate(() => new URL((window as unknown as { copied: string }).copied).pathname)).toBe("/app/");
  await copying.getByRole("link", { name: "Back to Posta" }).click();
  await expect(copying.getByRole("img", { name: "Posta" })).toBeVisible();
  await context.close();
});
