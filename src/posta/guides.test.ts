import { describe, expect, it } from "vitest";

import { guideGeometry } from "./guides";

describe("guideGeometry", () => {
  it("reels: UI bands outside the 3:4 profile grid and a safe zone stepped for the right-hand buttons", () => {
    const g = guideGeometry("reel", 1080, 1920);
    expect(g.grid).toEqual({ height: 1440, width: 1080, x: 0, y: 240 });
    expect(g.uiBands).toEqual([
      { height: 240, width: 1080, x: 0, y: 0 },
      { height: 240, width: 1080, x: 0, y: 1680 },
    ]);
    expect(g.safeZone).toEqual([
      { x: 89, y: 240 },
      { x: 991, y: 240 },
      { x: 991, y: 862 },
      { x: 910, y: 862 },
      { x: 910, y: 1469 },
      { x: 89, y: 1469 },
    ]);
    expect(g.labels.map((label) => label.text)).toEqual(["UI Elements", "Profile Grid", "Safe Zone – Reel"]);
  });

  it("stories: one safe zone with the UI Elements label on its top edge", () => {
    const g = guideGeometry("story", 1080, 1920);
    expect(g.grid).toBeNull();
    expect(g.safeZone[0]).toEqual({ x: 89, y: 219 });
    expect(g.safeZone[2]).toEqual({ x: 991, y: 1701 });
    expect(g.labels[0]).toMatchObject({ text: "UI Elements", y: 219 });
  });

  it("carousels: a safe zone labelled with the post size, scaled to the frame", () => {
    const g = guideGeometry("carousel", 1080, 1350);
    expect(g.safeZone[0]!.y).toBeCloseTo(111.4, 1);
    expect(g.labels[1]!.text).toBe("Safe Zone – Post 1080 × 1350 px");
    const half = guideGeometry("carousel", 540, 675);
    expect(half.safeZone[0]!.x).toBeCloseTo(44.5, 1);
  });
});
