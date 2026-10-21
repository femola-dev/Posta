// Fonts that ship with Posta (SIL Open Font License, from Fontsource), so a
// new project has good type in every browser before anything is uploaded:
// Safari and Firefox can't list the fonts installed on this computer. They
// load like uploaded fonts (font-library.ts registers them as FontFaces from
// their bytes), so preview and export draw them the same way. A text box
// stores just the family, like any uploaded font.

import bebasLatin from "@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url";
import bebasLatinExt from "@fontsource/bebas-neue/files/bebas-neue-latin-ext-400-normal.woff2?url";
import interItalic from "@fontsource-variable/inter/files/inter-latin-wght-italic.woff2?url";
import interItalicExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-italic.woff2?url";
import interNormal from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import interNormalExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url";
import playfairItalic from "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-italic.woff2?url";
import playfairItalicExt from "@fontsource-variable/playfair-display/files/playfair-display-latin-ext-wght-italic.woff2?url";
import playfairNormal from "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2?url";
import playfairNormalExt from "@fontsource-variable/playfair-display/files/playfair-display-latin-ext-wght-normal.woff2?url";

// Standard (Bryce Wilner, SIL OFL), also Posta's interface font (styles.css).
import standardBold from "../assets/fonts/standard/standard-bold-webfont.woff2?url";
import standardBoldItalic from "../assets/fonts/standard/standard-bold-italic-webfont.woff2?url";
import standardBook from "../assets/fonts/standard/standard-book-webfont.woff2?url";
import standardBookItalic from "../assets/fonts/standard/standard-book-italic-webfont.woff2?url";

// Fontsource's latin and latin-ext ranges.
const latin = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const latinExt = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

// One file covering every character it has.
const wholeFile = "U+0-10FFFF";

export type BundledFace = Readonly<{ style: "normal" | "italic"; unicodeRange: string; url: string; weight: string }>;
export type BundledFamily = Readonly<{ faces: readonly BundledFace[]; family: string; variable: boolean; weights: readonly number[] }>;

const pair = (style: "normal" | "italic", weight: string, base: string, ext: string): BundledFace[] => [
  { style, unicodeRange: latin, url: base, weight },
  { style, unicodeRange: latinExt, url: ext, weight },
];

export const bundledFamilies: readonly BundledFamily[] = [
  { faces: pair("normal", "400", bebasLatin, bebasLatinExt), family: "Bebas Neue", variable: false, weights: [400] },
  { faces: [...pair("normal", "100 900", interNormal, interNormalExt), ...pair("italic", "100 900", interItalic, interItalicExt)], family: "Inter", variable: true, weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { faces: [...pair("normal", "400 900", playfairNormal, playfairNormalExt), ...pair("italic", "400 900", playfairItalic, playfairItalicExt)], family: "Playfair Display", variable: true, weights: [400, 500, 600, 700, 800, 900] },
  {
    faces: [
      { style: "normal", unicodeRange: wholeFile, url: standardBook, weight: "400" },
      { style: "italic", unicodeRange: wholeFile, url: standardBookItalic, weight: "400" },
      { style: "normal", unicodeRange: wholeFile, url: standardBold, weight: "700" },
      { style: "italic", unicodeRange: wholeFile, url: standardBoldItalic, weight: "700" },
    ],
    family: "Standard",
    variable: false,
    weights: [400, 700],
  },
];
