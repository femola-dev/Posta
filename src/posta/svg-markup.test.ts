import { describe, expect, it } from "vitest";

import { cleanSvgFile, sizeSvg, svgAspect } from "./svg-markup";

describe("SVG markup", () => {
  it("sizes an SVG from its viewBox", () => {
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
