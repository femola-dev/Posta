// Which text boxes use a font this browser can't draw: an uploaded font whose
// file is gone, or an installed one that isn't on this computer (or that this
// browser can't read). Shared by the Text panel's warning and the badges on
// the canvas (the slide label and the text box).

import { isBundledFamily, type FontCatalog } from "../posta/font-library";
import type { InstalledFontsState } from "../posta/installed-fonts";
import type { TextBox } from "../posta/layout";

export type MissingFontReason = "unreadable" | "not-installed" | "not-uploaded";

export function missingFontReason(
  box: Pick<TextBox, "family" | "fontSource" | "text">,
  catalog: Pick<FontCatalog, "families" | "files">,
  installed: Pick<InstalledFontsState, "families" | "status">,
): MissingFontReason | null {
  if (box.family === null) return null;
  if (box.fontSource === "installed") {
    if (installed.status === "unsupported") return "unreadable";
    return installed.status === "ready" && !installed.families.some((entry) => entry.family === box.family) ? "not-installed" : null;
  }
  // Uploaded files still loading aren't missing yet, and built-in fonts never are.
  if (catalog.files.some((file) => file.status === "loading") || isBundledFamily(box.family)) return null;
  return catalog.families.some((entry) => entry.family === box.family) ? null : "not-uploaded";
}

/** "Avenir Next" is not installed on this computer… for the Text panel. */
export function describeMissingFont(family: string, reason: MissingFontReason): string {
  switch (reason) {
    case "unreadable":
      return `This box uses "${family}", a font installed on this computer, which this browser can't read. Upload its font file in Insert > Brand, or pick another font.`;
    case "not-installed":
      return `This box uses "${family}", which isn't installed on this computer. Pick another font.`;
    case "not-uploaded":
      return `This box uses "${family}", which isn't uploaded. Upload it in Insert > Brand, or pick another font.`;
  }
}

/** The families on a slide that can't be drawn as chosen, for the badges. */
export function missingFamilies(
  texts: readonly TextBox[],
  catalog: Pick<FontCatalog, "families" | "files">,
  installed: Pick<InstalledFontsState, "families" | "status">,
): string[] {
  const missing = texts.filter((box) => box.text.trim() !== "" && missingFontReason(box, catalog, installed) !== null);
  return [...new Set(missing.map((box) => box.family!))];
}
