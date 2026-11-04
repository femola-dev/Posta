import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { planSlideExports, selectedSlideBaseFileName, slideBaseFileName, valuesForSlide, zipFiles } from "./export-all";
import { postaTargets, readSelectedSlide, type MediaAsset } from "./slide-model";

const photo: MediaAsset = { assetKind: "file", fileName: "photo.png", id: "photo", mimeType: "image/png" };
const clip: MediaAsset = { assetKind: "file", fileName: "clip.mp4", id: "clip", mimeType: "video/mp4" };
const assets = [photo, clip];

const deck = (...slides: Record<string, unknown>[]) => ({
  [postaTargets.deck]: { format: "carousel", slides: slides.map((slide, index) => ({ id: `s${index + 1}`, ...slide })) },
});

describe("Export all slides", () => {
  it("names files posta-01, posta-02, … padded to sort in slide order", () => {
    expect(slideBaseFileName(0, 3)).toBe("posta-01");
    expect(slideBaseFileName(9, 12)).toBe("posta-10");
    expect(slideBaseFileName(4, 100)).toBe("posta-005");
  });

  it("plans every slide in order: video for a clip on the slide or in a media frame, image otherwise", () => {
    const values = {
      ...deck({}, { media: { assetId: "clip" } }, { media: { assetId: "photo" } }, {}),
      [postaTargets.layout]: { s4: { mediaFrames: [{ assetId: "clip", clipStart: 0, fit: "fill", height: 100, id: "f1", width: 100, x: 0, y: 0, zoom: 100 }], texts: [] } },
    };
    const plan = planSlideExports(values, assets);
    expect(plan.map((item) => [item.baseFileName, item.kind, item.slide.id])).toEqual([
      ["posta-01", "image", "s1"],
      ["posta-02", "video", "s2"],
      ["posta-03", "image", "s3"],
      ["posta-04", "video", "s4"],
    ]);
  });

  it("draws each slide by selecting only it", () => {
    const values = { ...deck({}, {}, {}), [postaTargets.selection]: { element: "text", id: "t1", slideId: "s1" } };
    expect(readSelectedSlide(valuesForSlide(values, "s3"), [])?.id).toBe("s3");
    expect(values[postaTargets.selection]).toEqual({ element: "text", id: "t1", slideId: "s1" });
  });

  it("names a single-slide export after the selected slide", () => {
    expect(selectedSlideBaseFileName({ ...deck({}, {}, {}), [postaTargets.selection]: { element: "slide", slideId: "s2" } }, [])).toBe("posta-02");
    expect(selectedSlideBaseFileName(deck({}, {}), [])).toBe("posta-01");
  });

  it("zips the files in slide order", async () => {
    const zip = await zipFiles([
      { bytes: new Uint8Array([1]), name: "posta-01.png" },
      { bytes: new Uint8Array([2, 2]), name: "posta-02.mp4" },
      { bytes: new Uint8Array([3]), name: "posta-03.png" },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(["posta-01.png", "posta-02.mp4", "posta-03.png"]);
    expect([...files["posta-02.mp4"]!]).toEqual([2, 2]);
  });
});
