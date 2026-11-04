// The one renderer for a Posta slide. The editor preview, JPG export and every
// MP4 frame call renderSlide, so "preview = export" holds by construction.
// The runtime owns the background fill underneath; this draws a transparent
// foreground in scene coordinates.

import { orderedElements, opacityKey } from "./elements";
import type { MediaItem } from "./media-frame";
import { drawGuides } from "./guides";
import { cssFontFamily } from "./font-library";
import {
  resolveLetterSpacing,
  resolveLineHeight,
  type TextEffects,
  isTextColorRole,
  type MediaPosition,
  type SlideLayout,
  type TextBox,
  type VectorElement,
} from "./layout";
import type { BrandSettings, Slide, SlideFormat } from "./slide-model";
import { onFontsChanged } from "./font-events";
import { vectorRecolors } from "./vector-image";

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

type Surface = HTMLCanvasElement | OffscreenCanvas;

function createSurface(width: number, height: number): Surface {
  return typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
}

// Device pixels per slide pixel under the context's current transform, so a
// tinted copy is as sharp as drawing the source directly would be.
function deviceScale(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform();
  return Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d), 1e-3);
}

// One tinted copy per image (keyed by colour and device size, so a resize
// re-tints instead of stretching an old, smaller copy). Video frames change
// every frame, so they are tinted on one shared scratch canvas instead.
const tintedSourceCache = new WeakMap<object, { key: string; surface: Surface }>();
let videoTintSurface: Surface | null = null;

function isVideoFrame(source: CanvasImageSource): boolean {
  return typeof VideoFrame !== "undefined" && source instanceof VideoFrame;
}

/**
 * The source drawn at width×height device pixels with a colour laid over it:
 * "tint" (half-strength overlay, media and logos) or "recolor" (every opaque
 * pixel becomes the colour, single-colour icons).
 */
function colored(media: DrawableSource, color: string, mode: "recolor" | "tint", width: number, height: number): CanvasImageSource | null {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const key = `${mode}|${color}|${w}x${h}`;
  const video = isVideoFrame(media.source);
  if (!video) {
    const cached = tintedSourceCache.get(media.source as object);
    if (cached?.key === key) return cached.surface;
  }
  let surface: Surface;
  if (video) {
    videoTintSurface ??= createSurface(w, h);
    surface = videoTintSurface;
    if (surface.width !== w) surface.width = w;
    if (surface.height !== h) surface.height = h;
  } else {
    // Reuse this source's surface at its new size (zooming changes it every
    // step) instead of allocating another canvas.
    const reused = tintedSourceCache.get(media.source as object)?.surface;
    surface = reused ?? createSurface(w, h);
    if (surface.width !== w) surface.width = w;
    if (surface.height !== h) surface.height = h;
  }
  const surfaceContext = surface.getContext("2d") as CanvasRenderingContext2D | null;
  if (!surfaceContext) return null;
  surfaceContext.globalCompositeOperation = "copy";
  drawSource(surfaceContext, media, 0, 0, w, h);
  surfaceContext.globalCompositeOperation = mode === "tint" ? "source-atop" : "source-in";
  surfaceContext.globalAlpha = mode === "tint" ? 0.5 : 1;
  surfaceContext.fillStyle = color;
  surfaceContext.fillRect(0, 0, w, h);
  surfaceContext.globalAlpha = 1;
  surfaceContext.globalCompositeOperation = "source-over";
  if (!video) tintedSourceCache.set(media.source as object, { key, surface });
  return surface;
}

function drawSource(
  ctx: CanvasRenderingContext2D,
  media: DrawableSource,
  x: number,
  y: number,
  width: number,
  height: number,
  tint?: string,
): void {
  if (tint) {
    const scale = deviceScale(ctx);
    const tinted = colored(media, tint, "tint", width * scale, height * scale);
    if (tinted) ctx.drawImage(tinted, x, y, width, height);
    return;
  }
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
  // Placed logos (layout.logos) by logo file id.
  logos?: ReadonlyMap<string, DrawableSource>;
  // The first logo file: draws a pre-1.3 slide logo not yet converted to
  // layout.logos (DeckSlide.logo).
  logo: DrawableSource | null;
  media: DrawableSource | null;
  framedMedia?: readonly Readonly<{ item: MediaItem; source: DrawableSource }>[];
  vectorSources?: ReadonlyMap<string, DrawableSource>;
  // Editor-only Instagram crop and safe-zone guides; never passed by export.
  guides?: SlideFormat | null;
  // Editor-only: grows the guide labels when zoomed out so they stay readable.
  guideLabelScale?: number;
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

// Wrapped lines by font, spacing, width and text: measuring is the expensive
// part of drawing text, and a drag or a playback frame redraws the same boxes.
// Cleared whenever a font finishes loading (measurements change with it).
const wrappedLines = new Map<string, readonly string[]>();
const maxWrappedLines = 512;
let watchingFonts = false;

export function invalidateTextLayout(): void {
  wrappedLines.clear();
}

/** The cached wrap of `text` in `font` at `width`; `measure` runs on a miss. */
export function cachedWrapText(font: string, letterSpacing: number, width: number, text: string, measure: (value: string) => number): readonly string[] {
  if (!watchingFonts && typeof document !== "undefined" && document.fonts) {
    watchingFonts = true;
    document.fonts.addEventListener("loadingdone", invalidateTextLayout);
    onFontsChanged(invalidateTextLayout);
  }
  const key = `${font}\u0000${letterSpacing}\u0000${width}\u0000${text}`;
  let lines = wrappedLines.get(key);
  if (!lines) {
    lines = wrapText(measure, text, width);
    if (wrappedLines.size >= maxWrappedLines) wrappedLines.delete(wrappedLines.keys().next().value!);
    wrappedLines.set(key, lines);
  }
  return lines;
}

/** Wraps a box's text inside its width and places the block by its alignment. */
export function layoutTextBox(ctx: CanvasRenderingContext2D, box: TextBox): TextBoxLayout {
  const font = textBoxFont(box);
  const letterSpacing = resolveLetterSpacing(box);
  ctx.font = font;
  ctx.letterSpacing = `${letterSpacing}px`;
  const lines = cachedWrapText(font, letterSpacing, box.width, box.text, (value) => ctx.measureText(value).width);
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
    ctx.fillStyle = isTextColorRole(box.color) ? brand.colors[box.color] : box.color;
    if (box.effects) {
      drawTextEffects(ctx, box, box.effects, placed);
      continue;
    }
    placed.lines.forEach((line, index) => {
      ctx.fillText(line, placed.x, placed.top + placed.lineAdvance * (index + 0.5));
    });
  }
}

/**
 * Text with effects, any of them together: highlight bars behind the lines,
 * then the outline around the letters, then the letters. A shadow falls from
 * the outlined letters (or the letters alone). Shadow sizes follow the font
 * size; the outline is `width` slide pixels outside each letter. The fill
 * style is already the text color.
 */
function drawTextEffects(ctx: CanvasRenderingContext2D, box: TextBox, effects: TextEffects, placed: TextBoxLayout): void {
  const textColor = ctx.fillStyle;
  const lineY = (index: number) => placed.top + placed.lineAdvance * (index + 0.5);
  const drawLines = (draw: (line: string, y: number) => void) => placed.lines.forEach((line, index) => draw(line, lineY(index)));
  const castShadow = () => {
    if (!effects.shadow) return;
    ctx.shadowColor = effects.shadow.color;
    ctx.shadowBlur = box.fontSize * 0.15;
    ctx.shadowOffsetY = box.fontSize * 0.06;
  };
  ctx.save();
  if (effects.highlight) {
    const padX = box.fontSize * 0.2;
    ctx.fillStyle = effects.highlight.color;
    placed.lines.forEach((line, index) => {
      const width = ctx.measureText(line).width;
      const left = box.align === "left" ? placed.x : box.align === "center" ? placed.x - width / 2 : placed.x - width;
      ctx.fillRect(left - padX, placed.top + placed.lineAdvance * index, width + padX * 2, placed.lineAdvance);
    });
    ctx.fillStyle = textColor;
  }
  if (effects.outline) {
    // Stroked twice as wide: the letters cover the inner half.
    ctx.save();
    castShadow();
    ctx.strokeStyle = effects.outline.color;
    ctx.lineWidth = effects.outline.width * 2;
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    drawLines((line, y) => ctx.strokeText(line, placed.x, y));
    ctx.restore();
  } else {
    castShadow();
  }
  drawLines((line, y) => ctx.fillText(line, placed.x, y));
  ctx.restore();
}

function drawVector(ctx: CanvasRenderingContext2D, vector: VectorElement, source?: DrawableSource): void {
  ctx.save();
  ctx.fillStyle = vector.color;
  ctx.strokeStyle = vector.color;
  ctx.lineWidth = Math.max(2, vector.width * 0.035);
  const { x, y, width, height } = vector;
  if (vector.kind !== "shape") {
    // A single-colour icon is decoded once in black and recoloured here, so
    // changing its colour needs no new SVG decode (vector-image.ts).
    const scale = deviceScale(ctx);
    const image = source && vectorRecolors(vector) ? colored(source, vector.color, "recolor", width * scale, height * scale) : source?.source;
    if (image) ctx.drawImage(image, x, y, width, height);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  switch (vector.shape) {
    case "ellipse": ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2); ctx.fill(); break;
    case "triangle": ctx.moveTo(x + width / 2, y); ctx.lineTo(x + width, y + height); ctx.lineTo(x, y + height); ctx.closePath(); ctx.fill(); break;
    case "line": ctx.moveTo(x, y + height / 2); ctx.lineTo(x + width, y + height / 2); ctx.stroke(); break;
    case "star": {
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 ? 0.22 : 0.48;
        const angle = -Math.PI / 2 + i * Math.PI / 5;
        const px = x + width / 2 + Math.cos(angle) * width * radius;
        const py = y + height / 2 + Math.sin(angle) * height * radius;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); break;
    }
    case "heart": {
      ctx.moveTo(x + width / 2, y + height * 0.9);
      ctx.bezierCurveTo(x + width * 0.05, y + height * 0.55, x + width * 0.05, y + height * 0.05, x + width / 2, y + height * 0.32);
      ctx.bezierCurveTo(x + width * 0.95, y + height * 0.05, x + width * 0.95, y + height * 0.55, x + width / 2, y + height * 0.9);
      ctx.fill(); break;
    }
    default: ctx.rect(x, y, width, height); ctx.fill();
  }
  ctx.restore();
}

export function getLogoPlacement(
  width: number,
  height: number,
  logo: Readonly<{ width: number; height: number }>,
  brand: BrandSettings,
): SceneRect {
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
  return { x, y, width: logoWidth, height: logoHeight };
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
      ctx.save();
      ctx.globalAlpha *= input.layout.opacity?.["media:background"] ?? 1;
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
        input.layout.mediaTint,
      );
      ctx.restore();
    }
    if (slide) {
      drawShade(ctx, width, height, slide, input.layout);
      for (const ref of orderedElements(input.layout)) {
        // Hidden layers (Layers in Selection) are neither shown nor exported.
        if (input.layout.hidden?.includes(opacityKey(ref))) continue;
        ctx.save();
        ctx.globalAlpha *= input.layout.opacity?.[opacityKey(ref)] ?? 1;
        if (ref.element === "media") {
          const media = input.framedMedia?.find(({item}) => item.id === ref.id);
          if (media) {
            const {item, source} = media;
            const placement = getMediaPlacement(item, source, item.fit, { x: 0, y: 0 }, item.zoom);
            ctx.beginPath(); ctx.rect(item.x, item.y, item.width, item.height); ctx.clip();
            drawSource(ctx, source, item.x + placement.x, item.y + placement.y, placement.width, placement.height, item.tint);
          }
        } else if (ref.element === "text") {
          drawTextBoxes(ctx, { ...input.layout, texts: input.layout.texts.filter(item => item.id === ref.id) }, input.brand, input.hiddenTextId ?? null);
        } else if (ref.element === "vector") {
          const vector = input.layout.vectors?.find(item => item.id === ref.id);
          if (vector) drawVector(ctx, vector, input.vectorSources?.get(vector.id));
        } else {
          const item = input.layout.logos?.find(item => item.id === ref.id);
          const source = item && input.logos?.get(item.assetId);
          if (item && source) drawSource(ctx, source, item.x, item.y, item.width, item.height, item.tint);
        }
        ctx.restore();
      }
      if (slide.settings.logo && input.logo) {
        const placed = input.layout.logoFrame ?? getLogoPlacement(width, height, input.logo, input.brand);
        drawSource(ctx, input.logo, placed.x, placed.y, placed.width, placed.height, input.layout.logoTint);
      }
    }
    if (input.guides && input.guides !== "custom") drawGuides(ctx, width, height, input.guides, input.guideLabelScale);
  } finally {
    ctx.restore();
  }
}
