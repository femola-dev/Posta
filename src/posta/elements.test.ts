import { describe, expect, it } from "vitest";

import {
  alignElements,
  boundsOf,
  resizeFromEdge,
  describeRefs,
  moveElements,
  removeElements,
  scaleElements,
  selectionFromRefs,
  selectionRefs,
  toggleInSelection,
} from "./elements";
import { createTextBox, defaultTextStyle, readSelection, readSelectionOnSlide, readSlideLayout, type SlideLayout } from "./layout";

const text = { ...createTextBox({ height: 1350, width: 1080 }, 72, defaultTextStyle), height: 100, id: "t1", width: 200, x: 100, y: 100 };
const layout: SlideLayout = {
  logos: [{ assetId: "a1", height: 50, id: "l1", width: 100, x: 500, y: 600 }],
  media: { x: 0, y: 0 },
  mediaFrames: [{ assetId: "m", clipStart: 0, fit: "fit", height: 100, id: "f1", width: 100, x: 0, y: 0, zoom: 100 }],
  texts: [text],
  vectors: [{ color: "#ff0000", height: 100, id: "v1", kind: "shape", shape: "rectangle", width: 100, x: 300, y: 200 }],
};
const t1 = { element: "text", id: "t1" } as const;
const v1 = { element: "vector", id: "v1" } as const;
const l1 = { element: "logo", id: "l1" } as const;

describe("multi-selection", () => {
  it("shift-click adds and removes elements", () => {
    let selection = toggleInSelection({ element: "slide", slideId: "s" }, t1, "s");
    expect(selection).toEqual({ element: "text", id: "t1", slideId: "s" });
    selection = toggleInSelection(selection, v1, "s");
    expect(selection).toEqual({ element: "multi", items: [t1, v1], slideId: "s" });
    selection = toggleInSelection(selection, t1, "s");
    expect(selection).toEqual({ element: "vector", id: "v1", slideId: "s" });
    // A selection on another slide starts over.
    expect(toggleInSelection(selection, l1, "other")).toEqual({ element: "logo", id: "l1", slideId: "other" });
  });

  it("lists refs and turns them back into a selection", () => {
    expect(selectionRefs({ element: "media", slideId: "s" })).toEqual([]);
    expect(selectionRefs({ element: "media", id: "f1", slideId: "s" })).toEqual([{ element: "media", id: "f1" }]);
    expect(selectionFromRefs("s", [])).toEqual({ element: "slide", slideId: "s" });
  });

  it("reads saved multi-selections and drops deleted elements", () => {
    const saved = readSelection({ element: "multi", items: [t1, v1, { element: "bogus", id: "x" }], slideId: "s" });
    expect(saved).toEqual({ element: "multi", items: [t1, v1], slideId: "s" });
    const withoutVector = { ...layout, vectors: [] };
    expect(readSelectionOnSlide(saved, "s", withoutVector)).toEqual({ element: "text", id: "t1", slideId: "s" });
    // A pre-1.3 logo selection (no id) falls back to the slide.
    expect(readSelection({ element: "logo", slideId: "s" })).toEqual({ element: "slide", slideId: "s" });
  });
});

describe("element edits", () => {
  it("finds the group's box", () => {
    expect(boundsOf(layout, [t1, v1, l1])).toEqual({ height: 550, width: 500, x: 100, y: 100 });
  });

  it("moves, scales and removes every listed element and nothing else", () => {
    const moved = moveElements(layout, [t1, l1], 10, -10);
    expect(moved.texts[0]).toMatchObject({ x: 110, y: 90 });
    expect(moved.logos![0]).toMatchObject({ x: 510, y: 590 });
    expect(moved.vectors![0]).toMatchObject({ x: 300, y: 200 });

    const from = boundsOf(layout, [t1, v1])!;
    const scaled = scaleElements(layout, [t1, v1], from, { ...from, height: from.height * 2, width: from.width * 2 });
    expect(scaled.texts[0]).toMatchObject({ height: 200, width: 400, x: 100, y: 100 });
    expect(scaled.vectors![0]).toMatchObject({ height: 200, width: 200, x: 500, y: 300 });

    const removed = removeElements(layout, [t1, l1]);
    expect(removed.texts).toEqual([]);
    expect(removed.logos).toEqual([]);
    expect(removed.vectors).toHaveLength(1);
    expect(removed.mediaFrames).toHaveLength(1);
  });

  it("names a multi-selection", () => {
    expect(describeRefs([t1, v1, { element: "vector", id: "v2" }])).toBe("1 text box, 2 shapes");
  });
});

describe("placed logos", () => {
  it("reads logos, dropping malformed and duplicate ones", () => {
    const read = readSlideLayout({ s: { logos: [
      { assetId: "a", height: 10, id: "l", tint: "#00ff00", width: 20, x: 1, y: 2 },
      { assetId: "a", height: 10, id: "l", width: 20, x: 1, y: 2 },
      { height: 10, id: "no-asset", width: 20, x: 1, y: 2 },
    ] } }, "s");
    expect(read.logos).toEqual([{ assetId: "a", height: 16, id: "l", tint: "#00ff00", width: 20, x: 1, y: 2 }]);
  });
});

describe("alignment", () => {
  it("aligns one element to the slide and several to their group's box", () => {
    const slide = { height: 1350, width: 1080, x: 0, y: 0 };
    expect(alignElements(layout, [v1], "right", slide).vectors![0]).toMatchObject({ x: 980, y: 200 });
    expect(alignElements(layout, [v1], "middle", slide).vectors![0]).toMatchObject({ y: 625 });
    const group = boundsOf(layout, [t1, v1])!;
    const left = alignElements(layout, [t1, v1], "left", group);
    expect(left.texts[0]!.x).toBe(100);
    expect(left.vectors![0]!.x).toBe(100);
    const bottom = alignElements(layout, [t1, v1], "bottom", group);
    expect(bottom.texts[0]!.y).toBe(200);
    expect(bottom.vectors![0]!.y).toBe(200);
    const center = alignElements(layout, [t1, v1], "center", group);
    expect(center.texts[0]!.x + 100).toBe(center.vectors![0]!.x + 50);
  });
});

describe("resizing from an edge", () => {
  const rect = { height: 100, width: 200, x: 100, y: 100 };
  it("keeps the opposite side in place", () => {
    expect(resizeFromEdge(rect, "e", 50, 30)).toEqual({ height: 100, width: 250, x: 100, y: 100 });
    expect(resizeFromEdge(rect, "w", 50, 30)).toEqual({ height: 100, width: 150, x: 150, y: 100 });
    expect(resizeFromEdge(rect, "n", 50, -20)).toEqual({ height: 120, width: 200, x: 100, y: 80 });
    expect(resizeFromEdge(rect, "se", 10, 10)).toEqual({ height: 110, width: 210, x: 100, y: 100 });
    expect(resizeFromEdge(rect, "nw", -10, -10)).toEqual({ height: 110, width: 210, x: 90, y: 90 });
  });

  it("never goes below 16px and snaps the moved edge", () => {
    expect(resizeFromEdge(rect, "w", 500, 0)).toMatchObject({ width: 16, x: 284 });
    expect(resizeFromEdge(rect, "s", 0, -500)).toMatchObject({ height: 16, y: 100 });
    const grid = (value: number) => Math.round(value / 16) * 16;
    expect(resizeFromEdge(rect, "e", 7, 0, grid)).toMatchObject({ width: 204 });
  });
});
