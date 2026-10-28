import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { catalogIcon, iconCategories, overviewPerCategory } from "./icon-catalog";
import { iconStyles, loadPhosphorCatalog, phosphorIcon, phosphorSvg, phosphorTitle, searchPhosphor } from "./phosphor";

describe("Phosphor icon styles", () => {
  it("names an icon in each of the six styles", () => {
    expect(phosphorIcon("heart", "regular")).toBe("ph:heart");
    expect(["thin", "light", "bold", "fill", "duotone"].map((style) => phosphorIcon("heart", style as never))).toEqual(
      ["ph:heart-thin", "ph:heart-light", "ph:heart-bold", "ph:heart-fill", "ph:heart-duotone"],
    );
    expect(phosphorTitle("ph:arrow-up-right-bold")).toBe("Arrow up right");
  });

  it("no icon name ends in a weight, so every name reads one way", () => {
    const names = readdirSync("node_modules/@phosphor-icons/core/assets/regular");
    expect(names.length).toBeGreaterThan(1000);
    expect(names.filter((name) => /-(thin|light|bold|fill|duotone)\.svg$/u.test(name))).toEqual([]);
  });
});

describe("Phosphor search", () => {
  it("finds icons by name, best match first", async () => {
    const icons = await loadPhosphorCatalog();
    const hearts = searchPhosphor(icons, "heart");
    expect(hearts[0]).toBe("heart");
    expect(hearts).toContain("heart-break");
    expect(searchPhosphor(icons, "arrow up right")[0]).toBe("arrow-up-right");
  });

  it("finds icons by Phosphor's tags, and needs every word to match", async () => {
    const icons = await loadPhosphorCatalog();
    expect(searchPhosphor(icons, "money")).toContain("currency-dollar");
    expect(searchPhosphor(icons, "heart zzzz")).toEqual([]);
    expect(searchPhosphor(icons, "  ")).toEqual([]);
  });
});

describe("Phosphor SVGs", () => {
  it("draws every style from the bundled files, in currentColor", async () => {
    for (const style of iconStyles) {
      const svg = await phosphorSvg(phosphorIcon("heart", style));
      expect(svg).toMatch(/^<svg width="512" height="512" /u);
      expect(svg).toContain('viewBox="0 0 256 256"');
      expect(svg).toContain('fill="currentColor"');
    }
  });

  it("refuses names that aren't Phosphor icons", async () => {
    await expect(phosphorSvg("mdi:heart")).rejects.toThrow(/not a Phosphor icon/u);
    await expect(phosphorSvg("ph:no-such-icon")).rejects.toThrow(/no icon/u);
  });
});

describe("icon catalog", () => {
  it("shows 50 icons before a search, in categories, in every style", () => {
    expect(iconCategories.length * overviewPerCategory).toBe(50);
    for (const category of iconCategories) expect(category.names.length).toBeGreaterThanOrEqual(overviewPerCategory);
    expect(catalogIcon("heart", "regular")).toBe("ph:heart");
    expect(catalogIcon("heart", "fill")).toBe("ph:heart-fill");
    expect(catalogIcon("heart", "duotone")).toBe("ph:heart-duotone");
  });

  it("uses only icons Phosphor has", async () => {
    const names = new Set((await loadPhosphorCatalog()).map((icon) => icon.name));
    expect(iconCategories.flatMap((category) => category.names).filter((name) => !names.has(name))).toEqual([]);
  });
});
