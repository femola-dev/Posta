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
  await page.clock.runFor(500);
  await expect(page).toHaveURL(/\/app\/$/u);
  await expect(page.locator("[data-posta-canvas]")).toBeAttached({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("the liquid look is fixed: no tweak panel, and the original lettering stays protected", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  await expect(page.locator(".goo-panel")).toHaveCount(0);
  await expect(page.getByText("Gooey settings")).toHaveCount(0);
  await page.locator(".landing-wordmark").hover();
  await page.clock.runFor(3_000);
  expect(await page.locator("#landing-goo-blur").evaluate((node) => Number(node.getAttribute("stdDeviation")))).toBeLessThanOrEqual(6.5);
  await expect(page.locator(".landing-wordmark-core.landing-ink-light")).not.toHaveAttribute("filter");
  // The letter openings are cut out of the melting copy, so the page shows through.
  await expect(page.locator(".landing-goo")).toHaveAttribute("clip-path", "url(#landing-counters)");
  // Nothing about the look is kept in the browser any more.
  expect(await page.evaluate(() => localStorage.getItem("posta:landing-goo:v1"))).toBeNull();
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

test("the letter outlines flow and seven blobs move through them", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto("/");
  await page.clock.runFor(500);
  const surface = page.locator(".landing-wordmark-surface");
  await expect(surface).toHaveAttribute("filter", "url(#landing-liquid-edge)");
  const field = page.locator("#landing-flow-offset");
  const before = await field.getAttribute("dx");
  await page.clock.runFor(2_000);
  expect(await field.getAttribute("dx")).not.toBe(before);
  const blobs = page.locator(".landing-blob");
  await expect(blobs).toHaveCount(7);
  expect(await blobs.evaluateAll((nodes) => nodes.filter((node) => Number(node.getAttribute("r")) > 0).length)).toBe(7);
  expect(await page.locator("#landing-frame-displacement").evaluate((node) => Number(node.getAttribute("scale")))).toBeLessThanOrEqual(24);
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

test("launch details: Crafted by links to the creator's profiles, Standard type, post previews, favicon and share image", async ({ page }) => {
  await page.goto("/");
  const social = page.getByRole("navigation", { name: "Social" }).getByRole("link");
  await expect(social).toHaveCount(3);
  // 18 px icons, the height of the text and switch on the right.
  expect(await page.locator(".landing-social img").evaluateAll((icons) => icons.map((icon) => [icon.getBoundingClientRect().width, icon.getBoundingClientRect().height]))).toEqual([[18, 18], [18, 18], [18, 18]]);
  // "Crafted by" sits 8 px before the icons, which are 8 px apart.
  await expect(page.locator(".landing-crafted")).toHaveText("Crafted by");
  expect(await page.evaluate(() => {
    const right = document.querySelector(".landing-crafted")!.getBoundingClientRect().right;
    const icons = [...document.querySelectorAll(".landing-social a")].map((link) => link.getBoundingClientRect());
    return [Math.round(icons[0]!.left - right), ...icons.slice(1).map((icon, index) => Math.round(icon.left - icons[index]!.right))];
  })).toEqual([8, 8, 8]);
  for (const [name, href] of [["femolaaa on X", "https://x.com/femolaaa"], ["femolaaa on Instagram", "https://www.instagram.com/femolaaa/"], ["isaac1804 on LinkedIn", "https://www.linkedin.com/in/isaac1804/"]] as const) {
    const link = page.getByRole("link", { name: `${name} (opens in a new tab)` });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/u);
  }
  // Set in the editor's typeface.
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?Standard"?,/u);
  // Every card in the ring shows a post made in Posta, and each loads.
  const cards = page.locator(".landing-ring li");
  await expect(cards).toHaveCount(24);
  await expect(cards.locator("img")).toHaveCount(24);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".landing-ring img")].every((img) => img.complete && img.naturalWidth > 0))).toBe(true);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /favicon/u);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://posta.madebymoro.com/og-image.png");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
});

test("the light / dark switch carries into the editor, and the editor's choice comes back", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  // Light by default: the page as designed, black ink on white.
  await expect(html).not.toHaveAttribute("data-theme");
  await expect(page.locator(".landing-wordmark-core.landing-ink-light")).toBeVisible();
  await expect(page.locator(".landing-wordmark-core.landing-ink-dark")).toBeHidden();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(10, 10, 14)");
  await expect(page.locator(".landing-wordmark-core.landing-ink-dark")).toBeVisible();
  await expect(page.locator(".landing-wordmark-core.landing-ink-light")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("appearance.theme.v1"))).toBe("dark");
  // Kept on reload, applied before the page's scripts run.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  // The editor opens in the mode picked here.
  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page.locator("[data-toolcraft-theme]").first()).toHaveAttribute("data-toolcraft-theme", "dark");
  // Switching it there changes the homepage too.
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(page.locator("[data-toolcraft-theme]").first()).toHaveAttribute("data-toolcraft-theme", "light");
  await page.goto("/");
  await expect(html).not.toHaveAttribute("data-theme");
});

test("a first visit is light on the homepage and in the editor, whatever the system setting", async ({ browser }) => {
  const page = await browser.newPage({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await page.goto("/app/");
  await expect(page.locator("[data-toolcraft-theme]").first()).toHaveAttribute("data-toolcraft-theme", "light");
  // Reloading keeps it light until the visitor switches.
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await page.close();
});
