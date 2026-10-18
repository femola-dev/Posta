import { describe, expect, it } from "vitest";

import { postaTargets } from "../posta/slide-model";
import { readExportNote } from "./export-all";

const deck = (...slides: Record<string, unknown>[]) => ({
  [postaTargets.deck]: { format: "carousel", slides: slides.map((slide, index) => ({ id: `s${index + 1}`, ...slide })) },
});

describe("export footer note", () => {
  it("says in the footer what each export saves", () => {
    const values = { ...deck({}, {}, {}), [postaTargets.selection]: { element: "slide", slideId: "s2" } };
    expect(readExportNote({ mediaAssets: [], values })).toBe(
      "PNG and MP4: slide 2 only. GIF: all 3 slides. Export all slides: one file per slide, zipped.",
    );
    const chosen = { ...values, [postaTargets.selection]: { element: "slide", slideId: "s1", slideIds: ["s1", "s3"] } };
    expect(readExportNote({ mediaAssets: [], values: chosen })).toContain("GIF: 2 selected slides.");
    expect(readExportNote({ mediaAssets: [], values: deck({}) })).toContain("GIF: slide 1.");
  });
});
