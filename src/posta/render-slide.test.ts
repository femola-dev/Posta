import { describe, expect, it } from "vitest";

import { getMediaPlacement, wrapText } from "./render-slide";
import {
  postaTargets,
  readBrand,
  readDeck,
  readSelectedSlide,
  readSlides,
  resolveSlides,
  setSlideCount,
  updateDeckSlide,
  type PostaMediaAsset,
} from "./slide-model";

// 10 units per character keeps wrapping arithmetic obvious.
const measure = (value: string) => value.length * 10;

describe("wrapText", () => {
  it("wraps words within the box width", () => {
    expect(wrapText(measure, "golden hour at baker beach", 120)).toEqual([
      "golden hour",
      "at baker",
      "beach",
    ]);
  });

  it("breaks a single word that is wider than the box", () => {
    expect(wrapText(measure, "supercalifragilistic", 80)).toEqual([
      "supercal",
      "ifragili",
      "stic",
    ]);
  });

  it("ignores repeated spaces and keeps explicit line breaks", () => {
    expect(wrapText(measure, "one  two\nthree", 1000)).toEqual(["one two", "three"]);
  });
});

describe("getMediaPlacement", () => {
  const frame = { height: 1350, width: 1080 };
  const wide = { height: 1080, width: 1920 };

  it("covers the slide in Fill and centers by default", () => {
    const placement = getMediaPlacement(frame, wide, "fill", { x: 0, y: 0 });
    expect(placement.height).toBeCloseTo(1350);
    expect(placement.width).toBeCloseTo(2400);
    expect(placement.x).toBeCloseTo(-660);
    expect(placement.y).toBeCloseTo(0);
  });

  it("aligns media edges to slide edges with Position -1 and 1", () => {
    // -1: the media's left edge sits on the slide's left edge.
    expect(getMediaPlacement(frame, wide, "fill", { x: -1, y: 0 }).x).toBeCloseTo(0);
    const right = getMediaPlacement(frame, wide, "fill", { x: 1, y: 0 });
    expect(right.x + right.width).toBeCloseTo(1080);
  });

  it("uses the same edge rule when the media is smaller than the slide (Fit)", () => {
    expect(getMediaPlacement(frame, wide, "fit", { x: 0, y: -1 }).y).toBeCloseTo(0);
    const bottom = getMediaPlacement(frame, wide, "fit", { x: 0, y: 1 });
    expect(bottom.y + bottom.height).toBeCloseTo(1350);
  });

  it("zoom enlarges media around the center", () => {
    const placement = getMediaPlacement(frame, { height: 1350, width: 1080 }, "fill", { x: 0, y: 0 }, 150);
    expect(placement.width).toBeCloseTo(1620);
    expect(placement.x).toBeCloseTo(-270);
    const topLeft = getMediaPlacement(frame, { height: 1350, width: 1080 }, "fill", { x: -1, y: -1 }, 150);
    expect(topLeft.x).toBeCloseTo(0);
    expect(topLeft.y).toBeCloseTo(0);
  });
});

describe("slide deck", () => {
  const asset = (id: string, mimeType: string, fileName = id): PostaMediaAsset => ({
    assetKind: "file",
    fileName,
    id,
    lifecycle: "ready",
    mimeType,
    sourceTarget: postaTargets.media,
  });

  it("starts with one empty carousel slide on a black background", () => {
    const deck = readDeck({});
    expect(deck.format).toBe("carousel");
    expect(deck.background).toBe("#000000");
    expect(deck.slides).toHaveLength(1);
    expect(resolveSlides(deck, [])[0]).toMatchObject({ asset: null, background: "#000000", kind: null });
  });

  it("turns v1.1 uploaded slides into deck slides with the same ids", () => {
    const deck = readDeck(
      { [postaTargets.media]: [{ fit: "fit", mediaId: "b" }, { mediaId: "a", shade: 400 }] },
      [asset("a", "video/mp4"), asset("b", "image/jpeg"), { ...asset("font", "font/ttf"), sourceTarget: postaTargets.fonts }],
    );
    expect(deck.slides.map((slide) => [slide.id, slide.media?.assetId, slide.mediaKind])).toEqual([
      ["a", "a", "video"],
      ["b", "b", "image"],
    ]);
    expect(deck.slides[0]!.shade).toBe(100);
    expect(deck.slides[1]!.fit).toBe("fit");
  });

  it("adds and removes slides at the end, between 1 and 20", () => {
    const one = readDeck({});
    const three = setSlideCount(one, 3);
    expect(three.slides).toHaveLength(3);
    expect(three.slides[0]!.id).toBe(one.slides[0]!.id);
    expect(setSlideCount(three, 0).slides).toHaveLength(1);
    expect(setSlideCount(three, 99).slides).toHaveLength(20);
  });

  it("uses a slide's own background over the default", () => {
    const deck = setSlideCount({ ...readDeck({}), background: "#222222" }, 2);
    const custom = updateDeckSlide(deck, deck.slides[1]!.id, { background: "#FF0000" });
    expect(resolveSlides(custom, []).map((slide) => slide.background)).toEqual(["#222222", "#FF0000"]);
  });

  it("resolves media and picks the selected slide", () => {
    const deck = updateDeckSlide(setSlideCount(readDeck({}), 2), "slide-1", { media: { assetId: "clip" } });
    const values = { [postaTargets.deck]: deck, [postaTargets.selection]: { element: "slide", slideId: deck.slides[1]!.id } };
    const slides = readSlides(values, [asset("clip", "", "clip.MOV")]);
    expect(slides[0]!.kind).toBe("video");
    expect(slides[1]!.kind).toBeNull();
    expect(readSelectedSlide(values, [])?.index).toBe(1);
    expect(readSelectedSlide({ [postaTargets.deck]: deck }, [])?.index).toBe(0);
  });

  it("falls back to brand defaults for invalid colors", () => {
    expect(readBrand({ [postaTargets.colorAccent]: "nope" }).colors.accent).toBe("#FF5A36");
  });
});
