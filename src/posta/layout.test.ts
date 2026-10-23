import { describe, expect, it } from "vitest";

import {
  createTextBox,
  defaultTextEffect,
  defaultTextStyle,
  matchMediaAnchor,
  matchTextBoxAnchor,
  placeMedia,
  placeTextBox,
  readSelectionOnSlide,
  readSlideLayout,
  readTextBox,
  removeTextBox,
  resolveLetterSpacing,
  resolveLineHeight,
  updateTextBox,
  withSlideLayout,
  withTextEffect,
} from "./layout";

const frame = { height: 1350, width: 1080 };
const margin = 72;

describe("slide layout", () => {
  it("reads a slide's media position and text boxes, dropping bad entries", () => {
    const layout = readSlideLayout(
      {
        a: {
          media: { x: 4, y: -0.5 },
          texts: [
            { fontSize: 5000, fontWeight: 650, id: "t1", lineHeight: { unit: "percent", value: 130 }, text: "Hi" },
            { text: "no id" },
          ],
        },
      },
      "a",
    );
    expect(layout.media).toEqual({ x: 1, y: -0.5 });
    expect(layout.texts).toHaveLength(1);
    expect(layout.texts[0]).toMatchObject({ fontSize: 1000, fontWeight: 700, id: "t1", text: "Hi", verticalAlign: "top" });
    expect(readSlideLayout(undefined, "missing")).toEqual({ vectors: [], media: { x: 0, y: 0 }, texts: [] });
  });

  it("adds, edits and removes text boxes without touching other slides", () => {
    const box = createTextBox(frame, margin, { ...defaultTextStyle, family: "Inter" }, "Hello");
    expect(box).toMatchObject({ family: "Inter", text: "Hello", width: 1080 - 2 * margin, x: margin });
    const value = withSlideLayout({ other: { media: { x: 1, y: 0 }, texts: [] } }, "a", { media: { x: 0, y: 0 }, texts: [box] });
    const edited = updateTextBox(readSlideLayout(value, "a"), box.id, { text: "Bye" });
    expect(edited.texts[0]!.text).toBe("Bye");
    expect(removeTextBox(edited, box.id).texts).toEqual([]);
    expect(readSlideLayout(value, "other").media).toEqual({ x: 1, y: 0 });
  });

  it("only keeps a selection that points at something on the current slide", () => {
    const layout = readSlideLayout({ a: { texts: [{ id: "t1" }] } }, "a");
    expect(readSelectionOnSlide({ element: "text", id: "t1", slideId: "a" }, "a", layout)).toEqual({ element: "text", id: "t1", slideId: "a" });
    expect(readSelectionOnSlide({ element: "text", id: "gone", slideId: "a" }, "a", layout)).toBeNull();
    expect(readSelectionOnSlide({ element: "media", slideId: "b" }, "a", layout)).toBeNull();
  });

  it("resolves line height and letter spacing like Figma", () => {
    expect(resolveLineHeight({ fontSize: 50, lineHeight: { unit: "auto" } })).toBe(60);
    expect(resolveLineHeight({ fontSize: 50, lineHeight: { unit: "percent", value: 150 } })).toBe(75);
    expect(resolveLineHeight({ fontSize: 50, lineHeight: { unit: "px", value: 40 } })).toBe(40);
    expect(resolveLetterSpacing({ fontSize: 50, letterSpacing: -2 })).toBe(-1);
  });
});

describe("movement", () => {
  const box = createTextBox(frame, margin, defaultTextStyle);

  it("places a text box at each anchor inside the margins and recognises it again", () => {
    const anchors = [
      "top-left",
      "top-center",
      "top-right",
      "center-left",
      "center",
      "center-right",
      "bottom-left",
      "bottom-center",
      "bottom-right",
    ] as const;
    const narrow = { ...box, width: 400 };
    for (const anchor of anchors) {
      const placed = { ...narrow, ...placeTextBox(narrow, anchor, frame, margin) };
      expect(matchTextBoxAnchor(placed, frame, margin)).toBe(anchor);
    }
    expect(placeTextBox(narrow, "bottom-right", frame, margin)).toEqual({
      x: 1080 - margin - 400,
      y: 1350 - margin - narrow.height,
    });
    expect(matchTextBoxAnchor({ ...narrow, x: 333, y: 444 }, frame, margin)).toBeNull();
  });

  it("aligns media to edges and recognises free positions", () => {
    expect(placeMedia("top-left")).toEqual({ x: -1, y: -1 });
    expect(placeMedia("center")).toEqual({ x: 0, y: 0 });
    expect(matchMediaAnchor(placeMedia("bottom-right"))).toBe("bottom-right");
    expect(matchMediaAnchor({ x: 0.3, y: 0 })).toBeNull();
  });
});

describe("text effects", () => {
  const box = readTextBox({ fontSize: 50, id: "t", text: "Hi" })!;

  it("shadow, outline and highlight can be on together, and each comes off on its own", () => {
    let next = withTextEffect(box, "shadow", defaultTextEffect("shadow", box.fontSize));
    next = withTextEffect(next, "outline", { color: "#FF0000", width: 12 });
    next = withTextEffect(next, "highlight", defaultTextEffect("highlight", box.fontSize));
    expect(Object.keys(next.effects!)).toEqual(["shadow", "outline", "highlight"]);
    expect(readTextBox(JSON.parse(JSON.stringify(next)))!.effects).toEqual(next.effects);
    next = withTextEffect(next, "outline", null);
    expect(next.effects).toEqual({ highlight: { color: "#FF5A36" }, shadow: { color: "#00000099" } });
    next = withTextEffect(withTextEffect(next, "shadow", null), "highlight", null);
    expect(next).not.toHaveProperty("effects");
  });

  it("a new outline is 8% of the font size; its width stays within 1 to 200 px", () => {
    expect(defaultTextEffect("outline", 50)).toEqual({ color: "#000000", width: 4 });
    expect(readTextBox({ effects: { outline: { color: "#000000", width: 999 } }, id: "t" })!.effects?.outline?.width).toBe(200);
    expect(readTextBox({ effects: { outline: { color: "#000000", width: 0 } }, id: "t" })!.effects?.outline?.width).toBe(1);
  });
});
