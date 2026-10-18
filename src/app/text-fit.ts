// Sizing a text box to its text: typing and double-clicking an edge (see
// SlideEditor.tsx), and restyling it in Selection (TypographyControl.tsx).
// Measuring needs the box's font loaded; `whenTextFontReady` waits for it.

import { ensureInstalledFace } from "../posta/installed-fonts";
import { resolveLetterSpacing, resolveLineHeight, type TextBox } from "../posta/layout";
import { cachedWrapText, textBoxFont } from "../posta/render-slide";

type Frame = Readonly<{ height: number; width: number }>;

// One canvas for every measurement (typing measures on each keystroke).
let measuring: CanvasRenderingContext2D | null | undefined;

function measuringContext(box: TextBox): CanvasRenderingContext2D | null {
  measuring ??= document.createElement("canvas").getContext("2d");
  const ctx = measuring;
  if (!ctx) return null;
  ctx.font = textBoxFont(box);
  ctx.letterSpacing = `${resolveLetterSpacing(box)}px`;
  return ctx;
}

/** Auto height: keeps the width, and the height fits the wrapped lines. */
export function fitTextHeight(box: TextBox): Pick<TextBox, "height" | "y"> {
  const ctx = measuringContext(box);
  if (!ctx) return { height: box.height, y: box.y };
  const lines = cachedWrapText(ctx.font, resolveLetterSpacing(box), box.width, box.text, (line) => ctx.measureText(line).width);
  const height = Math.max(16, Math.ceil(Math.max(1, lines.length) * resolveLineHeight(box)));
  return {
    height,
    y: box.verticalAlign === "middle" ? box.y + (box.height - height) / 2 : box.verticalAlign === "bottom" ? box.y + box.height - height : box.y,
  };
}

/** Auto width: unwrapped lines (up to the slide edge) and their height. */
export function fitTextDimensions(box: TextBox, text: string, frame: Frame): Pick<TextBox, "height" | "width" | "x" | "y"> {
  const ctx = measuringContext(box);
  if (!ctx) return { height: box.height, width: box.width, x: box.x, y: box.y };
  const maxWidth = Math.max(16, frame.width - box.x);
  const lines = cachedWrapText(ctx.font, resolveLetterSpacing(box), maxWidth, text, (line) => ctx.measureText(line).width);
  const width = Math.max(16, Math.min(maxWidth, Math.ceil(Math.max(0, ...lines.map((line) => ctx.measureText(line).width)) + 2)));
  const height = Math.max(16, Math.ceil(Math.max(1, lines.length) * resolveLineHeight(box)));
  return {
    height,
    width,
    x: box.align === "center" ? box.x + (box.width - width) / 2 : box.align === "right" ? box.x + box.width - width : box.x,
    y: box.verticalAlign === "middle" ? box.y + (box.height - height) / 2 : box.verticalAlign === "bottom" ? box.y + box.height - height : box.y,
  };
}

/** Whether the box is as wide as its text (sized by typing or a double-click), not a width the user set. */
export function hugsText(box: TextBox, frame: Frame): boolean {
  return box.text !== "" && Math.abs(fitTextDimensions(box, box.text, frame).width - box.width) <= 2;
}

/**
 * After a font, weight, size or spacing change: a box that hugged its text
 * hugs it again; any other box keeps its width and grows taller if the text
 * no longer fits (it never shrinks a height the user chose).
 */
export function refitTextBox(box: TextBox, hugged: boolean, frame: Frame): Pick<TextBox, "height" | "width" | "x" | "y"> | null {
  if (box.text === "") return null;
  if (hugged) return fitTextDimensions(box, box.text, frame);
  const fit = fitTextHeight(box);
  return fit.height > box.height ? { ...fit, width: box.width, x: box.x } : null;
}

/** Resolves once the box's font can be measured (or failed to load: then the fallback is measured). */
export async function whenTextFontReady(box: TextBox): Promise<void> {
  if (!box.family) return;
  if (box.fontSource === "installed") {
    await ensureInstalledFace({ face: box.fontFace, family: box.family, style: box.fontStyle, weight: box.fontWeight });
  }
  await document.fonts.load(textBoxFont(box), box.text || "A").catch(() => undefined);
}
