import { describe, expect, it } from "vitest";

import { groupInstalledFonts, packFamilies, unpackFamilies, type LocalFontData } from "./installed-fonts";

const face = (family: string, style: string, postscriptName = `${family}-${style}`.replace(/\s/gu, "")): LocalFontData => ({
  family,
  fullName: `${family} ${style}`,
  postscriptName,
  style,
});

describe("groupInstalledFonts", () => {
  it("groups faces into families sorted by name, keeping every face", () => {
    const families = groupInstalledFonts([
      face("Helvetica Neue", "Bold Italic"),
      face("Helvetica Neue", "Regular"),
      face("Georgia", "Regular"),
      face("Helvetica Neue", "Light"),
      face("Helvetica Neue", "Italic"),
    ]);
    expect(families.map((family) => family.family)).toEqual(["Georgia", "Helvetica Neue"]);
    expect(families[1]!.faces.map((f) => [f.styleName, f.weight, f.style])).toEqual([
      ["Light", 300, "normal"],
      ["Italic", 400, "italic"],
      ["Regular", 400, "normal"],
      ["Bold Italic", 700, "italic"],
    ]);
  });

  it("keeps faces that share a weight, regular width first", () => {
    const [avenir] = groupInstalledFonts([face("Avenir", "Roman"), face("Avenir", "Book")]);
    expect(avenir!.faces.map((f) => f.styleName)).toEqual(["Book", "Roman"]);
    const [helvetica] = groupInstalledFonts([face("Helvetica Neue", "Condensed Bold"), face("Helvetica Neue", "Bold")]);
    expect(helvetica!.faces.map((f) => [f.styleName, f.width])).toEqual([
      ["Bold", 5],
      ["Condensed Bold", 3],
    ]);
  });

  it("maps style names to weights like Figma", () => {
    const [family] = groupInstalledFonts(
      ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"].map((style) => face("Inter", style)),
    );
    expect(family!.faces.map((f) => f.weight)).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
  });

  it("handles 1,500 families quickly", () => {
    const fonts = Array.from({ length: 1500 }, (_, i) => ["Regular", "Bold", "Italic", "Bold Italic"].map((style) => face(`Family ${i}`, style))).flat();
    const start = performance.now();
    const families = groupInstalledFonts(fonts);
    expect(families).toHaveLength(1500);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it("saves and restores the list, and rejects a damaged one", () => {
    const families = groupInstalledFonts([face("Avenir", "Book"), face("Avenir", "Heavy Oblique"), face("Futura", "Medium")]);
    const saved = JSON.parse(JSON.stringify(packFamilies(families))) as unknown;
    expect(unpackFamilies(saved)).toEqual(families);
    expect(unpackFamilies([["Avenir", [["Avenir-Book", "Avenir Book"]]]])).toBeNull();
    expect(unpackFamilies("nope")).toBeNull();
  });
});
