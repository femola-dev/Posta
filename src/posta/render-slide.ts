// The one renderer for a Posta slide. The editor preview, JPG export and every
// MP4 frame call renderSlide, so "preview = export" holds by construction.
// The runtime owns the background fill underneath; this draws a transparent
// foreground in scene coordinates.

import { drawGuides } from "./guides";
import { cssFontFamily } from "./font-library";
import {
  resolveLetterSpacing,
  resolveLineHeight,
  type MediaPosition,
  type SlideLayout,
  type TextBox,
} from "./layout";
import type { BrandSettings, Slide, SlideFormat } from "./slide-model";

export type SceneRect = Readonly<{
  height: number;
  width: number;
  x: number;
  y: number;
}>;

export type DrawableSource = Readonly<{
  // Display size after rotation.
  height: number;
  // Clockwise rotation from the source's stored orientation (phone footage
  // often stores portrait video as rotated landscape).
  rotation?: 0 | 90 | 180 | 270;
  source: CanvasImageSource;
  width: number;
}>;

function drawSource(
  ctx: CanvasRenderingContext2D,
  media: DrawableSource,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const rotation = media.rotation ?? 0;
  if (rotation === 0) {
    ctx.drawImage(media.source, x, y, width, height);
    return;
  }
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const sideways = rotation === 90 || rotation === 270;
  const drawWidth = sideways ? height : width;
  const drawHeight = sideways ? width : height;
  ctx.drawImage(media.source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
}

export type SlideRenderInput = Readonly<{
  brand: BrandSettings;
  // Editor only: the text box being typed into is shown by the live editor
  // instead, so it is not drawn twice.
  hiddenTextId?: string | null;
  layout: SlideLayout;
  logo: DrawableSource | null;
  media: DrawableSource | null;
  // Editor-only Instagram crop and safe-zone guides; never passed by export.
  guides?: SlideFormat | null;
  slide: Slide | null;
}>;

// Canvas 2D has no text wrapping, and wrapping is where preview/export
// mismatches usually start, so both paths share this.
export function wrapText(
  measure: (value: string) => number,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (word.length === 0) continue;
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      // A single word wider than the box breaks by character instead of
      // overflowing the slide edge.
      let start = 0;
      while (measure(line) > maxWidth && line.length > 1) {
        let end = start + 1;
        while (end < word.length && measure(word.slice(start, end + 1)) <= maxWidth) {
          end += 1;
        }
        lines.push(word.slice(start, end));
        start = end;
        line = word.slice(start);
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export function getMediaPlacement(
  frame: Readonly<{ height: number; width: number }>,
  media: Readonly<{ height: number; width: number }>,
  fit: "fill" | "fit",
  position: MediaPosition,
  zoom = 100,
): { height: number; width: number; x: number; y: number } {
  const scale =
    (fit === "fill"
      ? Math.max(frame.width / media.width, frame.height / media.height)
      : Math.min(frame.width / media.width, frame.height / media.height)) *
    (zoom / 100);
  const width = media.width * scale;
  const height = media.height * scale;
  // Position aligns edges: -1 puts the media's left/top edge on the slide's
  // left/top edge, +1 the right/bottom edges, 0 centers it. The same rule
  // works whether the media overflows the slide (Fill) or not (Fit).
  return {
    height,
    width,
    x: ((frame.width - width) / 2) * (1 + position.x),
    y: ((frame.height - height) / 2) * (1 + position.y),
  };
}

function drawShade(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  slide: Slide,
  layout: SlideLayout,
): void {
  const alpha = slide.settings.shade / 100;
  // The shade only exists to keep text readable over media; a slide without
  // media or text stays untouched.
  if (!slide.kind) return;
  const texts = layout.texts.filter((box) => box.text.trim() !== "");
  if (alpha <= 0 || texts.length === 0) return;
  const rgb = texts[0]!.color === "dark" ? "255, 255, 255" : "0, 0, 0";
  // Darken toward the side the text sits on.
  const center = texts.reduce((sum, box) => sum + box.y + box.height / 2, 0) / texts.length / height;
  if (center > 0.4 && center < 0.6) {
    ctx.fillStyle = `rgba(${rgb}, ${alpha * 0.7})`;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  const gradient =
    center >= 0.6
      ? ctx.createLinearGradient(0, height * 0.35, 0, height)
      : ctx.createLinearGradient(0, height * 0.65, 0, 0);
  gradient.addColorStop(0, `rgba(${rgb}, 0)`);
  gradient.addColorStop(1, `rgba(${rgb}, ${alpha})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

export function textBoxFont(box: Pick<TextBox, "family" | "fontFace" | "fontSize" | "fontSource" | "fontStyle" | "fontWeight">): string {
  return `${box.fontStyle === "italic" ? "italic " : ""}${box.fontWeight} ${box.fontSize}px ${cssFontFamily(box.family, box.fontSource, box.fontFace)}`;
}

export type TextBoxLayout = Readonly<{
  lineAdvance: number;
  lines: readonly string[];
  // Top of the first line and the x each line is drawn at, in slide pixels.
  top: number;
  x: number;
}>;

/** Wraps a box's text inside its width and places the block by its alignment. */
export function layoutTextBox(ctx: CanvasRenderingContext2D, box: TextBox): TextBoxLayout {
  ctx.font = textBoxFont(box);
  ctx.letterSpacing = `${resolveLetterSpacing(box)}px`;
  const lines = wrapText((value) => ctx.measureText(value).width, box.text, box.width);
  const lineAdvance = resolveLineHeight(box);
  const blockHeight = lines.length * lineAdvance;
  const top =
    box.verticalAlign === "top"
      ? box.y
      : box.verticalAlign === "middle"
        ? box.y + (box.height - blockHeight) / 2
        : box.y + box.height - blockHeight;
  const x = box.align === "left" ? box.x : box.align === "center" ? box.x + box.width / 2 : box.x + box.width;
  return { lineAdvance, lines, top, x };
}

function drawTextBoxes(
  ctx: CanvasRenderingContext2D,
  layout: SlideLayout,
  brand: BrandSettings,
  hiddenTextId: string | null,
): void {
  for (const box of layout.texts) {
    if (box.id === hiddenTextId || box.text === "") continue;
    const placed = layoutTextBox(ctx, box);
    ctx.textAlign = box.align;
    // Center each line's glyphs in its line box, like CSS line-height does,
    // so the live editor and the canvas line up.
    ctx.textBaseline = "middle";
    ctx.fillStyle = brand.colors[box.color];
    placed.lines.forEach((line, index) => {
      ctx.fillText(line, placed.x, placed.top + placed.lineAdvance * (index + 0.5));
    });
  }
}

function drawLogo(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  logo: DrawableSource,
  brand: BrandSettings,
): void {
  const logoWidth = (width * brand.logoWidth) / 100;
  const logoHeight = logoWidth * (logo.height / logo.width);
  const margin = brand.margin;
  const [vertical, horizontal = "center"] = brand.logoAnchor.split("-") as [
    string,
    string | undefined,
  ];
  const horizontalPart = brand.logoAnchor === "center" ? "center" : horizontal;
  const x =
    horizontalPart === "left"
      ? margin
      : horizontalPart === "right"
        ? width - margin - logoWidth
        : (width - logoWidth) / 2;
  const y =
    vertical === "top"
      ? margin
      : vertical === "bottom"
        ? height - margin - logoHeight
        : (height - logoHeight) / 2;
  ctx.drawImage(logo.source, x, y, logoWidth, logoHeight);
}

export function renderSlide(
  ctx: CanvasRenderingContext2D,
  rect: SceneRect,
  input: SlideRenderInput,
): void {
  const { width, height } = rect;
  ctx.save();
  try {
    ctx.translate(rect.x, rect.y);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    const slide = input.slide;
    if (slide) {
      ctx.fillStyle = slide.background;
      ctx.fillRect(0, 0, width, height);
    }
    if (slide && input.media) {
      const placement = getMediaPlacement(
        rect,
        input.media,
        slide.settings.fit,
        input.layout.media,
        slide.settings.zoom,
      );
      drawSource(
        ctx,
        input.media,
        placement.x,
        placement.y,
        placement.width,
        placement.height,
      );
    }
    if (slide) {
      drawShade(ctx, width, height, slide, input.layout);
      drawTextBoxes(ctx, input.layout, input.brand, input.hiddenTextId ?? null);
      if (slide.settings.logo && input.logo) {
        drawLogo(ctx, width, height, input.logo, input.brand);
      }
    }
    if (input.guides) drawGuides(ctx, width, height, input.guides);
  } finally {
    ctx.restore();
  }
}
