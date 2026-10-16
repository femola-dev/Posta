import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { describeFontWeight, fontInfoFromFileName, readFaceProperties, readFontInfo, singleFace } from "./font-files";

const toBuffer = (bytes: Buffer) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

describe("fontInfoFromFileName", () => {
  it.each([
    ["Inter-SemiBoldItalic.woff2", { family: "Inter", style: "italic", variable: false, weight: 600 }],
    ["Montserrat-Bold.ttf", { family: "Montserrat", style: "normal", variable: false, weight: 700 }],
    ["PlayfairDisplay-Regular.otf", { family: "Playfair Display", style: "normal", variable: false, weight: 400 }],
    ["Brand Sans Extra Light.woff", { family: "Brand Sans", style: "normal", variable: false, weight: 200 }],
    ["inter-latin-wght-normal.woff2", { family: "inter", style: "normal", variable: true, weight: 400 }],
    ["Inter[wght].ttf", { family: "Inter", style: "normal", variable: true, weight: 400 }],
    ["Gilroy.woff2", { family: "Gilroy", style: "normal", variable: false, weight: 400 }],
  ])("%s", (fileName, expected) => {
    expect(fontInfoFromFileName(fileName)).toEqual(expected);
  });
});

describe("readFontInfo", () => {
  const arialBoldItalic = "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf";

  it.skipIf(!existsSync(arialBoldItalic))("reads family, weight and italic from a TTF's own tables", () => {
    const info = readFontInfo(toBuffer(readFileSync(arialBoldItalic)), "renamed.ttf");
    expect(info).toEqual({ family: "Arial", style: "italic", variable: false, weight: 700 });
  });

  it("falls back to the file name for WOFF2", () => {
    const bytes = readFileSync("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
    expect(readFontInfo(toBuffer(bytes), "Inter-Bold.woff2")).toMatchObject({ family: "Inter", weight: 700 });
  });

  it("falls back to the file name for garbage", () => {
    expect(readFontInfo(new ArrayBuffer(8), "Brand-Black.ttf")).toMatchObject({ family: "Brand", weight: 900 });
  });
});

describe("describeFontWeight", () => {
  it("names weights like Figma", () => {
    expect(describeFontWeight(400, "normal")).toBe("Regular");
    expect(describeFontWeight(400, "italic")).toBe("Italic");
    expect(describeFontWeight(600, "italic")).toBe("Semi Bold Italic");
  });
});

describe("readFaceProperties", () => {
  const avenir = "/System/Library/Fonts/Avenir.ttc";
  const helvetica = "/System/Library/Fonts/HelveticaNeue.ttc";

  it.skipIf(!existsSync(avenir))("reads each face of a collection by PostScript name", () => {
    const bytes = toBuffer(readFileSync(avenir));
    expect(readFaceProperties(bytes, "Avenir-Book")).toMatchObject({ subfamily: "Book", weight: 400, width: 5 });
    expect(readFaceProperties(bytes, "Avenir-Roman")).toMatchObject({ subfamily: "Roman", weight: 400 });
    // The file says Heavy is 900 and Black 800; the names alone can't tell.
    expect(readFaceProperties(bytes, "Avenir-Heavy")?.weight).toBe(900);
    expect(readFaceProperties(bytes, "Avenir-Black")?.weight).toBe(800);
    expect(readFaceProperties(bytes, "Avenir-Oblique")?.italic).toBe(true);
  });

  it.skipIf(!existsSync(helvetica))("reads width for condensed faces", () => {
    const bytes = toBuffer(readFileSync(helvetica));
    expect(readFaceProperties(bytes, "HelveticaNeue-CondensedBold")).toMatchObject({ weight: 700, width: 3 });
    expect(readFaceProperties(bytes, "HelveticaNeue-UltraLight")).toMatchObject({ weight: 100, width: 5 });
  });

  it("returns null for data it can't read", () => {
    expect(readFaceProperties(new ArrayBuffer(16))).toBeNull();
  });
});

describe("singleFace", () => {
  const collection = "/System/Library/Fonts/HelveticaNeue.ttc";
  it.skipIf(!existsSync(collection))("cuts one face out of a collection, as a font of its own", () => {
    const bytes = toBuffer(readFileSync(collection));
    for (const name of ["HelveticaNeue-Bold", "HelveticaNeue-CondensedBold"]) {
      const face = singleFace(bytes, name)!;
      expect(new DataView(face).getUint32(0)).not.toBe(0x74746366);
      expect(face.byteLength).toBeLessThan(bytes.byteLength);
      expect(readFaceProperties(face)?.postscriptName).toBe(name);
    }
    expect(singleFace(bytes, "Nope-Regular")).toBeNull();
  });

  it.skipIf(!existsSync("/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf"))("leaves a single font as it is", () => {
    const bytes = toBuffer(readFileSync("/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf"));
    expect(singleFace(bytes, "Arial-BoldItalicMT")).toBe(bytes);
  });
});
