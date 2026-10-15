import { describe, expect, it } from "vitest";

import { catalogIcon, iconCategories, overviewPerCategory } from "./icon-catalog";
import { cleanSvgFile, matchesIconStyle, parseIconName, readIconSearch, sizeSvg, styleQuery, svgAspect } from "./iconify";

describe("Iconify", () => {
  it("parses icon names", () => {
    expect(parseIconName("mdi:heart-outline")).toEqual({ name: "heart-outline", prefix: "mdi" });
    expect(parseIconName("fa6-solid:house")).toEqual({ name: "house", prefix: "fa6-solid" });
    expect(parseIconName("../etc:passwd")).toBeNull();
    expect(parseIconName("heart")).toBeNull();
  });

  it("reads a search response, with each set's license", () => {
    const result = readIconSearch({
      collections: { mdi: { license: { spdx: "Apache-2.0", title: "Apache 2.0" }, name: "Material Design Icons", palette: false } },
      icons: ["mdi:heart", "not an icon", "mdi:heart-outline"],
    }, 64);
    expect(result.icons).toEqual(["mdi:heart", "mdi:heart-outline"]);
    expect(result.more).toBe(false);
    expect(result.sets.mdi).toEqual({ license: "Apache 2.0", name: "Material Design Icons", palette: false });
    expect(readIconSearch({ icons: Array.from({ length: 32 }, (_, i) => `mdi:i${i}`) }, 32).more).toBe(true);
  });
});

describe("SVG markup", () => {
  it("sizes an Iconify SVG from its viewBox", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 12"><path d="M0 0h24v12H0z"/></svg>';
    expect(svgAspect(svg)).toBe(2);
    const sized = sizeSvg(svg);
    expect(sized).toContain('width="512" height="256"');
    expect(sized).not.toContain("1em");
    expect(sized).toContain('viewBox="0 0 24 12"');
  });

  it("adds a viewBox when sizing an SVG that only had width and height", () => {
    const sized = sizeSvg('<svg width="100" height="50"><rect width="100" height="50"/></svg>');
    expect(sized).toMatch(/^<svg width="512" height="256" viewBox="0 0 100 50"/u);
  });

  it("cleans an uploaded SVG file", () => {
    const cleaned = cleanSvgFile(`<?xml version="1.0"?>
      <svg viewBox="0 0 200 100" onload="alert(1)"><script>alert(2)</script>
      <a href="https://example.com"><rect width="10" height="10"/></a>
      <foreignObject><div>hi</div></foreignObject><use href="#a"/></svg>`)!;
    expect(cleaned).toMatch(/^<svg width="512" height="256" xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u);
    expect(cleaned).not.toMatch(/alert|onload|example\.com|foreignObject/u);
    expect(cleaned).toContain('href="#a"');
    expect(cleanSvgFile("<html>no svg here</html>")).toBeNull();
  });
});

describe("icon styles", () => {
  it("builds style searches", () => {
    expect(styleQuery("heart", "fill")).toBe("heart style:fill");
    expect(styleQuery("heart", "line")).toBe("heart style:stroke");
    expect(styleQuery("heart", "duotone")).toBe("heart duotone");
  });

  it("keeps only icons of the chosen style", () => {
    const icons = ["mdi:heart", "mdi:heart-outline", "solar:heart-bold", "solar:heart-linear", "ph:heart-duotone", "ic:twotone-home", "ri:heart-fill", "tabler:heart-filled"];
    expect(icons.filter((icon) => matchesIconStyle(icon, "fill"))).toEqual(["mdi:heart", "solar:heart-bold", "ri:heart-fill", "tabler:heart-filled"]);
    expect(icons.filter((icon) => matchesIconStyle(icon, "line"))).toEqual(["mdi:heart", "mdi:heart-outline", "solar:heart-linear"]);
    expect(icons.filter((icon) => matchesIconStyle(icon, "duotone"))).toEqual(["ph:heart-duotone", "ic:twotone-home"]);
  });
});

describe("icon catalog", () => {
  it("shows 50 icons before a search, in categories, in every style", () => {
    expect(iconCategories.length * overviewPerCategory).toBe(50);
    for (const category of iconCategories) expect(category.names.length).toBeGreaterThanOrEqual(overviewPerCategory);
    expect(catalogIcon("heart", "line")).toBe("ph:heart");
    expect(catalogIcon("heart", "fill")).toBe("ph:heart-fill");
    expect(catalogIcon("heart", "duotone")).toBe("ph:heart-duotone");
  });
});
