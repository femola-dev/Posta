import { describe, expect, it } from "vitest";

import { eyedropperHex } from "./ColorControl";

describe("eyedropper colors", () => {
  it("reads hex and rgb() results as #RRGGBB", () => {
    expect(eyedropperHex("#1a2b3c")).toBe("#1A2B3C");
    expect(eyedropperHex("rgb(255, 0, 16)")).toBe("#FF0010");
    expect(eyedropperHex("rgba(1, 2, 3, 0.5)")).toBe("#010203");
    expect(eyedropperHex("not a color")).toBeNull();
  });
});
