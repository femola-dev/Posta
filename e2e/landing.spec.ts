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
  expect(await blurAmount()).toBeGreaterThan(restBlur * 2);
  await page.mouse.move(10, 10);
  await page.clock.runFor(5_000);
  expect(await blurAmount()).toBeCloseTo(restBlur, 1);

  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page).toHaveURL(/\/app\/$/u);
  await expect(page.locator("[data-posta-canvas]")).toBeAttached({ timeout: 30_000 });
  expect(errors).toEqual([]);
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
  await page.close();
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
