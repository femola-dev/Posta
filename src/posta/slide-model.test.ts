import { describe, expect, it } from "vitest";

import { slideGap, slideStride } from "./slide-model";

describe("slide spacing", () => {
  it("starts every slide on the 16px pixel grid, at least 96px apart", () => {
    expect(slideGap(1080)).toBe(104);
    expect(slideStride(1080)).toBe(1184);
    for (const width of [1080, 1081, 1000, 1024, 333]) {
      expect(slideStride(width) % 16).toBe(0);
      expect(slideGap(width)).toBeGreaterThanOrEqual(96);
      expect(slideGap(width)).toBeLessThan(96 + 16);
    }
  });
});
