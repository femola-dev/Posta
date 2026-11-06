import { expect, test } from "@playwright/test";

test("Get Started covers the homepage, holds while the editor loads, then reveals it upward with Glimm or the CSS fallback", async ({ page }) => {
  let releaseApp!: () => void;
  const appBlocked = new Promise<void>((resolve) => { releaseApp = resolve; });
  await page.route("**/src/app-bootstrap.tsx*", async (route) => {
    await appBlocked;
    await route.continue();
  });
  try {
    await page.goto("/");
    await page.getByRole("link", { name: "Get Started" }).click();
    await expect(page).toHaveURL(/\/app\/$/u);
    const overlay = page.locator("#posta-enter");
    await expect(overlay).toHaveAttribute("data-phase", "hold");
    await expect(overlay).toBeVisible();
    await expect(page.locator("#root")).toBeEmpty();
    releaseApp();
    await expect(page.locator("[data-posta-canvas]")).toBeAttached();
    await expect(overlay).toHaveAttribute("data-renderer", /^(glimm|css)$/u);
    // The new view is uncovered from the bottom: the curtain's edge follows the
    // band upward with Glimm, a growing inset with the CSS fallback.
    await expect.poll(() => page.locator(".posta-entry-veil").evaluate((veil) => {
      const style = getComputedStyle(veil);
      const revealed = Number.parseFloat(style.getPropertyValue("--edge"));
      return revealed > 0 || /inset\(0px 0px [1-9][\d.]*%(?: 0px)?\)/u.test(style.clipPath);
    })).toBe(true);
    await expect(overlay).toHaveCount(0);
    // Reload and direct editor links do not replay an entrance.
    await page.reload();
    await expect(overlay).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole("link", { name: "Get Started" })).toBeVisible();
    await expect(page.locator(".posta-entry-overlay")).toHaveCount(0);
  } finally { releaseApp(); }
});

test("reduced motion opens the editor without a sweep", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page).toHaveURL(/\/app\/$/u);
  await expect(page.locator("[data-posta-canvas]")).toBeAttached();
  await expect(page.locator(".posta-entry-overlay")).toHaveCount(0);
});

test("without WebGL the plain wipe still completes and leaves the editor usable", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args: Parameters<typeof getContext>) {
      if (String(args[0]).includes("webgl")) return null;
      return Reflect.apply(getContext, this, args);
    } as typeof getContext;
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page).toHaveURL(/\/app\/$/u);
  await expect(page.locator("#posta-enter")).toHaveAttribute("data-renderer", "css");
  await expect(page.locator("#posta-enter")).toHaveCount(0);
  await expect(page.locator("[data-posta-canvas]")).toBeVisible();
});
