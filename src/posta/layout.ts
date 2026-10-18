// Per-slide positions for media frames, the logo, and text boxes.
// Stored as one JSON value (target `slides.layout`) keyed by slide id, so
// undo, saving and settings export treat a layout edit like any other edit.
// Pure functions only; the canvas, panel controls and export share them.

import { readMediaFrame, readMediaItems, type MediaFrame, type MediaItem } from "./media-frame";

export const layoutTarget = "slides.layout";
export const selectionTarget = "editor.selection";
export const pixelGridSize = 16;

export type TextColorRole = "light" | "dark" | "accent";
export function isTextColorRole(value: string): value is TextColorRole { return value === "light" || value === "dark" || value === "accent"; }
export type TextAlignH = "left" | "center" | "right";
export type TextAlignV = "top" | "middle" | "bottom";
export type FontStyle = "normal" | "italic";
// Where a text box's font comes from: a file uploaded into Posta, or a font
// installed on this computer (read through Chrome's Local Font Access API).
export type FontSource = "uploaded" | "installed";

export type LineHeight =
  | Readonly<{ unit: "auto" }>
  | Readonly<{ unit: "percent"; value: number }>
  | Readonly<{ unit: "px"; value: number }>;

// A text effect drawn behind the letters (shadow), around them (outline) or
// behind each line (highlight), in `effectColor`.
export type TextEffect = "shadow" | "outline" | "highlight";
export const textEffectDefaults: Readonly<Record<TextEffect, string>> = { highlight: "#FF5A36", outline: "#000000", shadow: "#00000099" };

export type TextBox = Readonly<{
  align: TextAlignH;
  effect?: TextEffect;
  effectColor?: string;
  color: TextColorRole | `#${string}`;
  // Uploaded font family name; null uses the system font.
  family: string | null;
  // Installed fonts: the exact face's PostScript name (e.g. "Avenir-Book"), so
  // faces that share a weight stay distinct. Null for uploaded/system fonts.
  fontFace: string | null;
  fontSize: number;
  fontSource: FontSource;
  fontStyle: FontStyle;
  fontWeight: number;
  height: number;
  id: string;
  // Percent of the font size, like Figma.
  letterSpacing: number;
  lineHeight: LineHeight;
  text: string;
  verticalAlign: TextAlignV;
  width: number;
  // Box position in slide pixels.
  x: number;
  y: number;
}>;

export type VectorElement = Readonly<{
  color: string;
  height: number;
  id: string;
  // "icon": an Iconify (or older Lucide) icon; "svg": a file the user
  // uploaded. Both draw `svg`, with currentColor set to `color`.
  kind: "shape" | "icon" | "svg";
  // The shape name, the icon name ("mdi:heart") or the SVG's file name.
  shape: "rectangle" | "ellipse" | "triangle" | "line" | "star" | "heart" | string;
  svg?: string;
  width: number;
  x: number;
  y: number;
}>;

export type MediaPosition = Readonly<{ x: number; y: number }>;

// A brand logo placed on a slide: any uploaded logo file (Insert > Brand),
// freely positioned and sized with its proportions kept. A slide can hold
// several.
export type LogoItem = MediaFrame & Readonly<{ assetId: string; id: string; tint?: string }>;

// Something on a slide that can be selected, moved and resized on its own.
export type ElementKind = "text" | "vector" | "media" | "logo";
export type ElementRef = Readonly<{ element: ElementKind; id: string }>;

export type SlideLayout = Readonly<{
  // -1..1 within the media's overflow; 0 is centered.
  media: MediaPosition;
  order?: readonly ElementRef[];
  opacity?: Readonly<Record<string, number>>;
  // Layers hidden (not drawn, not exported) or locked (not picked or moved on
  // the canvas), by opacityKey ("text:<id>").
  hidden?: readonly string[];
  locked?: readonly string[];
  mediaFrames?: readonly MediaItem[];
  logos?: readonly LogoItem[];
  // Before v4 a slide showed the one logo file at one frame (DeckSlide.logo
  // switched it on). Kept only so old workspaces can be converted to `logos`.
  logoFrame?: MediaFrame;
  logoTint?: string;
  texts: readonly TextBox[];
  vectors?: readonly VectorElement[];
  mediaTint?: string;
}>;

export type LayoutValue = Readonly<Record<string, SlideLayout>>;

export type Selection =
  | Readonly<{ element: "logo"; id: string; slideId: string }>
  // Shift-click: several elements of one slide, edited together.
  | Readonly<{ element: "multi"; items: readonly ElementRef[]; slideId: string }>
  | Readonly<{ element: "slide"; slideId: string; slideIds?: readonly string[] }>
  | Readonly<{ element: "media"; id?: string; slideId: string }>
  | Readonly<{ element: "text"; id: string; slideId: string }>
  | Readonly<{ element: "vector"; id: string; slideId: string }>
  | null;

export const emptySlideLayout: SlideLayout = { media: { x: 0, y: 0 }, texts: [] };
export const autoLineHeight = 1.2;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {};
}

function readLineHeight(value: unknown): LineHeight {
  const item = record(value);
  if (item.unit === "percent") return { unit: "percent", value: clamp(num(item.value, 120), 50, 400) };
  if (item.unit === "px") return { unit: "px", value: clamp(num(item.value, 48), 1, 2000) };
  return { unit: "auto" };
}

export function readTextBox(value: unknown): TextBox | null {
  const item = record(value);
  if (typeof item.id !== "string" || item.id === "") return null;
  return {
    align: oneOf(item.align, ["left", "center", "right"], "left"),
    ...(item.effect === "shadow" || item.effect === "outline" || item.effect === "highlight" ? { effect: item.effect } : {}),
    ...(typeof item.effectColor === "string" && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/iu.test(item.effectColor) ? { effectColor: item.effectColor } : {}),
    color: typeof item.color === "string" && /^#[0-9a-f]{6}$/iu.test(item.color)
      ? item.color as `#${string}`
      : oneOf(item.color, ["light", "dark", "accent"], "light"),
    family: typeof item.family === "string" && item.family !== "" ? item.family : null,
    fontSource: oneOf(item.fontSource, ["uploaded", "installed"], "uploaded"),
    fontFace: typeof item.fontFace === "string" && item.fontFace !== "" ? item.fontFace : null,
    fontSize: clamp(num(item.fontSize, 64), 4, 1000),
    fontStyle: oneOf(item.fontStyle, ["normal", "italic"], "normal"),
    fontWeight: clamp(Math.round(num(item.fontWeight, 400) / 100) * 100, 100, 900),
    height: clamp(num(item.height, 200), 8, 10_000),
    id: item.id,
    letterSpacing: clamp(num(item.letterSpacing, 0), -50, 200),
    lineHeight: readLineHeight(item.lineHeight),
    text: typeof item.text === "string" ? item.text : "",
    verticalAlign: oneOf(item.verticalAlign, ["top", "middle", "bottom"], "top"),
    width: clamp(num(item.width, 600), 8, 10_000),
    x: num(item.x, 0),
    y: num(item.y, 0),
  };
}

export function readSlideLayout(layout: unknown, slideId: string): SlideLayout {
  const item = record(record(layout)[slideId]);
  const media = record(item.media);
  const texts = Array.isArray(item.texts)
    ? item.texts.map(readTextBox).filter((box): box is TextBox => box !== null)
    : [];
  const vectors = Array.isArray(item.vectors)
    ? item.vectors.flatMap((raw) => {
        const vector = record(raw);
        if (typeof vector.id !== "string" || vector.id === "") return [];
        return [{
          color: typeof vector.color === "string" && /^#[0-9a-f]{6}$/iu.test(vector.color) ? vector.color : "#e11d48",
          height: clamp(num(vector.height, 180), 8, 10_000),
          id: vector.id,
          kind: oneOf(vector.kind, ["shape", "icon", "svg"], "shape"),
          shape: typeof vector.shape === "string" ? vector.shape : "rectangle",
          ...(typeof vector.svg === "string" ? { svg: vector.svg } : {}),
          width: clamp(num(vector.width, 240), 8, 10_000),
          x: num(vector.x, 0),
          y: num(vector.y, 0),
        } satisfies VectorElement];
      })
    : [];
  return {
    ...(Array.isArray(item.logos) ? { logos: readLogoItems(item.logos) } : {}),
    ...(readMediaFrame(item.logoFrame) ? { logoFrame: readMediaFrame(item.logoFrame)! } : {}),
    ...(typeof item.logoTint === "string" && /^#[0-9a-f]{6}$/iu.test(item.logoTint) ? { logoTint: item.logoTint } : {}),
    ...(typeof item.mediaTint === "string" && /^#[0-9a-f]{6}$/iu.test(item.mediaTint) ? { mediaTint: item.mediaTint } : {}),
    ...(Array.isArray(item.mediaFrames) ? { mediaFrames: readMediaItems(item.mediaFrames) } : {}),
    ...(Array.isArray(item.order) ? { order: item.order.map(readElementRef).filter((ref): ref is ElementRef => ref !== null) } : {}),
    ...(Array.isArray(item.hidden) ? { hidden: item.hidden.filter((key): key is string => typeof key === "string") } : {}),
    ...(Array.isArray(item.locked) ? { locked: item.locked.filter((key): key is string => typeof key === "string") } : {}),
    ...(item.opacity ? { opacity: Object.fromEntries(Object.entries(record(item.opacity)).flatMap(([key, value]) => typeof value === "number" && Number.isFinite(value) ? [[key, clamp(value, 0, 1)]] : [])) } : {}),
    media: { x: clamp(num(media.x, 0), -1, 1), y: clamp(num(media.y, 0), -1, 1) },
    texts,
    vectors,
  };
}

export function readLogoItems(value: unknown): LogoItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((raw) => {
    const item = record(raw);
    const frame = readMediaFrame(item);
    if (!frame || typeof item.id !== "string" || typeof item.assetId !== "string" || seen.has(item.id)) return [];
    seen.add(item.id);
    return [{
      ...frame,
      assetId: item.assetId,
      id: item.id,
      ...(typeof item.tint === "string" && /^#[0-9a-f]{6}$/iu.test(item.tint) ? { tint: item.tint } : {}),
    }];
  });
}

const elementKinds: readonly ElementKind[] = ["text", "vector", "media", "logo"];

function readElementRef(value: unknown): ElementRef | null {
  const item = record(value);
  return typeof item.id === "string" && elementKinds.includes(item.element as ElementKind)
    ? { element: item.element as ElementKind, id: item.id }
    : null;
}

/**
 * Slides chosen as whole slides (label click, Shift-click, Cmd/Ctrl+A). A
 * plain slide selection (clicking empty slide space) only marks the slide
 * being worked on, so GIF export and Delete leave it alone.
 */
export function selectedSlideIds(selection: Selection): readonly string[] {
  return selection?.element === "slide" ? (selection.slideIds ?? []) : [];
}

export function readSelection(value: unknown): Selection {
  const item = record(value);
  if (typeof item.slideId !== "string") return null;
  if (item.element === "media") return { element: "media", ...(typeof item.id === "string" ? { id: item.id } : {}), slideId: item.slideId };
  // A pre-v4 logo selection has no id; it falls back to the slide.
  if (item.element === "logo") return typeof item.id === "string" ? { element: "logo", id: item.id, slideId: item.slideId } : { element: "slide", slideId: item.slideId };
  if (item.element === "multi" && Array.isArray(item.items)) {
    const items = item.items.map(readElementRef).filter((ref): ref is ElementRef => ref !== null);
    return items.length > 0 ? { element: "multi", items, slideId: item.slideId } : { element: "slide", slideId: item.slideId };
  }
  if (item.element === "slide") return { element: "slide", slideId: item.slideId, ...(Array.isArray(item.slideIds) ? { slideIds: item.slideIds.filter((id): id is string => typeof id === "string") } : {}) };
  if (item.element === "text" && typeof item.id === "string") {
    return { element: "text", id: item.id, slideId: item.slideId };
  }
  if (item.element === "vector" && typeof item.id === "string") return { element: "vector", id: item.id, slideId: item.slideId };
  return null;
}

/** The selection, but only when it points at something on `slideId`. */
export function readSelectionOnSlide(value: unknown, slideId: string | null, layout: SlideLayout): Selection {
  const selection = readSelection(value);
  if (!selection || selection.slideId !== slideId) return null;
  if (selection.element === "media" && selection.id && !layout.mediaFrames?.some((frame) => frame.id === selection.id)) return null;
  if (selection.element === "text" && !layout.texts.some((box) => box.id === selection.id)) return null;
  if (selection.element === "vector" && !layout.vectors?.some((vector) => vector.id === selection.id)) return null;
  if (selection.element === "logo" && !layout.logos?.some((logo) => logo.id === selection.id)) return null;
  if (selection.element === "multi") {
    // Drop elements deleted since; one left is a plain selection again.
    const items = selection.items.filter((ref) => hasElement(layout, ref));
    if (items.length === 0) return null;
    if (items.length === 1) return { ...items[0]!, slideId: selection.slideId } as Selection;
    return items.length === selection.items.length ? selection : { ...selection, items };
  }
  return selection;
}

/** Whether the element still exists on this slide. */
export function hasElement(layout: SlideLayout, ref: ElementRef): boolean {
  switch (ref.element) {
    case "text": return layout.texts.some((box) => box.id === ref.id);
    case "vector": return !!layout.vectors?.some((vector) => vector.id === ref.id);
    case "media": return !!layout.mediaFrames?.some((frame) => frame.id === ref.id);
    case "logo": return !!layout.logos?.some((logo) => logo.id === ref.id);
  }
}

export function withSlideLayout(layout: unknown, slideId: string, next: SlideLayout): LayoutValue {
  return { ...(record(layout) as LayoutValue), [slideId]: next };
}

export function updateTextBox(
  slide: SlideLayout,
  id: string,
  patch: Partial<Omit<TextBox, "id">>,
): SlideLayout {
  return { ...slide, texts: slide.texts.map((box) => (box.id === id ? { ...box, ...patch } : box)) };
}

export function updateVector(slide: SlideLayout, id: string, patch: Partial<Omit<VectorElement, "id">>): SlideLayout {
  return { ...slide, vectors: (slide.vectors ?? []).map((vector) => vector.id === id ? { ...vector, ...patch } : vector) };
}

export function newLogoId(): string {
  idCounter += 1;
  return `logo-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function newVectorId(): string {
  idCounter += 1;
  return `vector-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function removeTextBox(slide: SlideLayout, id: string): SlideLayout {
  return { ...slide, texts: slide.texts.filter((box) => box.id !== id) };
}

export function resolveLineHeight(box: Pick<TextBox, "fontSize" | "lineHeight">): number {
  switch (box.lineHeight.unit) {
    case "px":
      return box.lineHeight.value;
    case "percent":
      return (box.fontSize * box.lineHeight.value) / 100;
    default:
      return box.fontSize * autoLineHeight;
  }
}

export function resolveLetterSpacing(box: Pick<TextBox, "fontSize" | "letterSpacing">): number {
  return (box.fontSize * box.letterSpacing) / 100;
}

export type TextStyle = Pick<
  TextBox,
  | "align"
  | "color"
  | "family"
  | "fontFace"
  | "fontSize"
  | "fontSource"
  | "fontStyle"
  | "fontWeight"
  | "letterSpacing"
  | "lineHeight"
  | "verticalAlign"
>;

export const defaultTextStyle: TextStyle = {
  align: "left",
  color: "light",
  family: null,
  fontFace: null,
  fontSize: 72,
  fontSource: "uploaded",
  fontStyle: "normal",
  fontWeight: 400,
  letterSpacing: 0,
  lineHeight: { unit: "auto" },
  verticalAlign: "top",
};

let idCounter = 0;
export function newTextBoxId(): string {
  idCounter += 1;
  return `text-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

/** A new box across the safe width, centered vertically, two lines tall. */
export function createTextBox(
  frame: Readonly<{ height: number; width: number }>,
  margin: number,
  style: TextStyle,
  text = "Type something",
): TextBox {
  const width = Math.max(40, frame.width - margin * 2);
  const height = Math.max(40, Math.round(resolveLineHeight(style) * 2));
  return {
    ...style,
    height,
    id: newTextBoxId(),
    text,
    width,
    x: margin,
    y: Math.round((frame.height - height) / 2),
  };
}

// --- Movement ---------------------------------------------------------------

export type Anchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

function splitAnchor(anchor: Anchor): { h: TextAlignH; v: TextAlignV } {
  if (anchor === "center") return { h: "center", v: "middle" };
  const [v, h] = anchor.split("-") as [string, string];
  return {
    h: h === "left" ? "left" : h === "right" ? "right" : "center",
    v: v === "top" ? "top" : v === "bottom" ? "bottom" : "middle",
  };
}

function joinAnchor(h: TextAlignH | null, v: TextAlignV | null): Anchor | null {
  if (!h || !v) return null;
  if (h === "center" && v === "middle") return "center";
  const vPart = v === "middle" ? "center" : v;
  return `${vPart}-${h}` as Anchor;
}

/** Moves a box so it sits at `anchor` inside the slide's safe margins. */
export function placeTextBox(
  box: TextBox,
  anchor: Anchor,
  frame: Readonly<{ height: number; width: number }>,
  margin: number,
): Pick<TextBox, "x" | "y"> {
  const { h, v } = splitAnchor(anchor);
  return {
    x: h === "left" ? margin : h === "right" ? frame.width - margin - box.width : (frame.width - box.width) / 2,
    y: v === "top" ? margin : v === "bottom" ? frame.height - margin - box.height : (frame.height - box.height) / 2,
  };
}

/** The anchor a box currently matches, or null when it was moved freely. */
export function matchTextBoxAnchor(
  box: TextBox,
  frame: Readonly<{ height: number; width: number }>,
  margin: number,
): Anchor | null {
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  const h: TextAlignH | null = near(box.x, margin)
    ? "left"
    : near(box.x, frame.width - margin - box.width)
      ? "right"
      : near(box.x, (frame.width - box.width) / 2)
        ? "center"
        : null;
  const v: TextAlignV | null = near(box.y, margin)
    ? "top"
    : near(box.y, frame.height - margin - box.height)
      ? "bottom"
      : near(box.y, (frame.height - box.height) / 2)
        ? "middle"
        : null;
  return joinAnchor(h, v);
}

/** Media position for an anchor: the edge of the media's overflow it shows. */
export function placeMedia(anchor: Anchor): MediaPosition {
  const { h, v } = splitAnchor(anchor);
  return { x: h === "left" ? -1 : h === "right" ? 1 : 0, y: v === "top" ? -1 : v === "bottom" ? 1 : 0 };
}

export function placeVector(vector: Pick<VectorElement, "width" | "height">, anchor: Anchor, frame: Readonly<{ height: number; width: number }>, margin: number): Pick<VectorElement, "x" | "y"> {
  const { h, v } = splitAnchor(anchor);
  return { x: h === "left" ? margin : h === "right" ? frame.width - margin - vector.width : (frame.width - vector.width) / 2,
    y: v === "top" ? margin : v === "bottom" ? frame.height - margin - vector.height : (frame.height - vector.height) / 2 };
}

export function matchVectorAnchor(vector: Pick<VectorElement, "x" | "y" | "width" | "height">, frame: Readonly<{ height: number; width: number }>, margin: number): Anchor | null {
  return matchTextBoxAnchor({ ...vector, id: "", text: "", align: "left", color: "light", family: null, fontFace: null, fontSize: 1, fontSource: "uploaded", fontStyle: "normal", fontWeight: 400, letterSpacing: 0, lineHeight: { unit: "auto" }, verticalAlign: "top" } as TextBox, frame, margin);
}

export function matchMediaAnchor(position: MediaPosition): Anchor | null {
  const axis = (value: number) => (value <= -0.999 ? -1 : value >= 0.999 ? 1 : Math.abs(value) < 0.001 ? 0 : null);
  const x = axis(position.x);
  const y = axis(position.y);
  if (x === null || y === null) return null;
  return joinAnchor(x < 0 ? "left" : x > 0 ? "right" : "center", y < 0 ? "top" : y > 0 ? "bottom" : "middle");
}
