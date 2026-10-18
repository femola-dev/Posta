import { describe, expect, it } from "vitest";

import { cloneSlideLayout, deleteSlides, duplicateSlide, moveSlide, slideHasContent } from "./deck-ops";
import { arrangeLayers, copyElements, elementBelow, elementsInRect, orderedElements, pasteElements, toggleLayerFlag } from "./elements";
import { readSlideLayout, type SlideLayout } from "./layout";
import { clipTime } from "./media-frame";
import { snapLines, snapMove } from "./snapping";
import { readDeck } from "./slide-model";

const vector = (id: string, x: number, y = 0) => ({ color: "#000000", height: 100, id, kind: "shape" as const, shape: "rectangle", width: 100, x, y });
const layout: SlideLayout = { media: { x: 0, y: 0 }, texts: [], vectors: [vector("a", 0), vector("b", 50), vector("c", 400)] };
const ids = (refs: readonly { id: string }[]) => refs.map((ref) => ref.id);

describe("layers", () => {
  it("brings to front, sends to back and steps several together", () => {
    const a = { element: "vector" as const, id: "a" };
    expect(ids(orderedElements(arrangeLayers(layout, [a], "front")))).toEqual(["b", "c", "a"]);
    expect(ids(orderedElements(arrangeLayers(layout, [{ element: "vector", id: "c" }], "back")))).toEqual(["c", "a", "b"]);
    expect(ids(orderedElements(arrangeLayers(layout, [a, { element: "vector", id: "b" }], "forward")))).toEqual(["c", "a", "b"]);
    expect(arrangeLayers(layout, [{ element: "vector", id: "c" }], "front")).toBe(layout);
  });

  it("picks the element underneath, and hidden or locked ones are skipped", () => {
    const point = { x: 60, y: 10 };
    expect(elementBelow(layout, point, [])?.id).toBe("a");
    expect(elementBelow(layout, point, [{ element: "vector", id: "a" }])?.id).toBe("b");
    const locked = toggleLayerFlag(layout, { element: "vector", id: "a" }, "locked");
    expect(elementBelow(locked, point, [{ element: "vector", id: "b" }])?.id).toBe("b");
    expect(ids(elementsInRect(layout, { height: 10, width: 60, x: 0, y: 0 }))).toEqual(["a", "b"]);
    expect(toggleLayerFlag(locked, { element: "vector", id: "a" }, "locked").locked).toBeUndefined();
  });

  it("pastes copies with new ids on top, shifted", () => {
    const clip = copyElements(layout, [{ element: "vector", id: "c" }]);
    const pasted = pasteElements(layout, clip, { x: 24, y: 24 });
    expect(pasted.refs).toHaveLength(1);
    expect(pasted.refs[0]!.id).not.toBe("c");
    expect(pasted.layout.vectors?.at(-1)).toMatchObject({ x: 424, y: 24 });
    expect(orderedElements(pasted.layout).at(-1)).toEqual(pasted.refs[0]);
  });
});

describe("snapping", () => {
  it("snaps an edge or center to the slide and other elements within reach", () => {
    const lines = snapLines(layout, [{ element: "vector", id: "c" }], { height: 1350, width: 1080 }, 72);
    expect(snapMove({ height: 100, width: 100, x: 103, y: 500 }, lines, 6)).toMatchObject({ dx: -3, dy: 0 });
    // The slide's center line: 1080 / 2 = 540.
    const centered = snapMove({ height: 100, width: 100, x: 488, y: 500 }, lines, 6);
    expect(centered.dx).toBe(2);
    expect(centered.guides).toContainEqual({ at: 540, axis: "x" });
    expect(snapMove({ height: 100, width: 100, x: 300, y: 500 }, lines, 6)).toMatchObject({ dx: 0, dy: 0, guides: [] });
  });
});

describe("slides", () => {
  const values = {
    "slides.deck": { format: "carousel", slides: [{ id: "s1" }, { id: "s2" }, { id: "s3" }] },
    "slides.layout": { s1: { texts: [{ id: "t1", text: "One" }], opacity: { "text:t1": 0.5 } } },
  };
  const deck = readDeck(values);

  it("duplicates a slide with its own element ids", () => {
    const edit = duplicateSlide(deck, values["slides.layout"], "s1")!;
    expect(edit.deck.slides.map((slide) => slide.id).slice(0, 1)).toEqual(["s1"]);
    expect(edit.deck.slides).toHaveLength(4);
    const copy = readSlideLayout(edit.layout, edit.selectId!);
    expect(copy.texts[0]!.text).toBe("One");
    expect(copy.texts[0]!.id).not.toBe("t1");
    expect(copy.opacity).toEqual({ [`text:${copy.texts[0]!.id}`]: 0.5 });
    expect(cloneSlideLayout(readSlideLayout(values["slides.layout"], "s2")).texts).toEqual([]);
  });

  it("moves and deletes slides, and knows which ones hold content", () => {
    expect(moveSlide(deck, {}, "s1", 2)!.deck.slides.map((slide) => slide.id)).toEqual(["s2", "s3", "s1"]);
    const removed = deleteSlides(deck, values["slides.layout"], ["s1"])!;
    expect(removed.deck.slides.map((slide) => slide.id)).toEqual(["s2", "s3"]);
    expect(removed.layout).toEqual({});
    expect(slideHasContent(deck, values["slides.layout"], "s1")).toBe(true);
    expect(slideHasContent(deck, values["slides.layout"], "s2")).toBe(false);
  });
});

describe("clip range", () => {
  it("plays from the start and loops within the end", () => {
    expect(clipTime(2, undefined, 5)).toBe(7);
    expect(clipTime(2, 4, 1)).toBe(3);
    expect(clipTime(2, 4, 3)).toBe(3);
  });
});
