// Posta's slides. A deck (target `slides.deck`) holds the format, the default
// background and an ordered list of slides; each slide may hold one photo or
// video. Pure functions only, so preview, export and tests share one
// interpretation.

import type { TextColorRole } from "./layout";

export const postaTargets = {
  colorAccent: "colors.accent",
  colorDark: "colors.dark",
  colorLight: "colors.light",
  deck: "slides.deck",
  fonts: "type.fonts",
  guides: "slides.guides",
  layout: "slides.layout",
  logo: "logo.file",
  logoAnchor: "logo.anchor",
  logoWidth: "logo.width",
  // Uploaded slide media; slides point at these assets by id.
  media: "slides.media",
  mediaPanel: "editor.media",
  selection: "editor.selection",
} as const;

export type { TextColorRole } from "./layout";
export type MediaFit = "fill" | "fit";
export type MediaKind = "image" | "video";
export type LogoAnchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

// --- Formats ----------------------------------------------------------------

export type SlideFormat = "reel" | "story" | "carousel" | "custom";

export const slideFormats: Readonly<Record<SlideFormat, Readonly<{ height: number; label: string; width: number }>>> = {
  custom: { height: 1350, label: "Custom", width: 1080 },
  carousel: { height: 1350, label: "Carousel", width: 1080 },
  reel: { height: 1920, label: "Reel", width: 1080 },
  story: { height: 1920, label: "Story", width: 1080 },
};

export const maxSlides = 20;
// Space between slides on the canvas, in slide pixels: at least 96, rounded
// up so every slide's left edge lands on the 16px pixel grid (1080-wide
// slides get a 104px gap, so they start at 0, 1184, 2368, …).
export const minSlideGap = 96;
export const slideGridSize = 16;

export function slideGap(slideWidth: number): number {
  return Math.ceil((slideWidth + minSlideGap) / slideGridSize) * slideGridSize - slideWidth;
}

/** Distance from one slide's left edge to the next one's. */
export function slideStride(slideWidth: number): number {
  return slideWidth + slideGap(slideWidth);
}

// --- Deck -------------------------------------------------------------------

export type DeckSlide = Readonly<{
  // A slide-specific background; null uses the deck default.
  background: string | null;
  clipStart: number;
  // Where a slide video stops (seconds into the file); see clipTime.
  clipEnd?: number;
  fit: MediaFit;
  id: string;
  // Pre-v4: this slide shows the one logo file. Converted to placed logos
  // (layout.logos) on load, then false; new slides start without it.
  logo: boolean;
  media: Readonly<{ assetId: string }> | null;
  // Which kind the Media section uploads next.
  mediaKind: MediaKind;
  shade: number;
  // Percent; 100 fits the media exactly by the Fit/Fill rule.
  zoom: number;
}>;

export type Deck = Readonly<{
  background: string;
  format: SlideFormat;
  slides: readonly DeckSlide[];
}>;

export const defaultBackground = "#000000";

export const slideDefaults: Omit<DeckSlide, "id"> = {
  background: null,
  clipStart: 0,
  fit: "fill",
  logo: false,
  media: null,
  mediaKind: "image",
  shade: 0,
  zoom: 100,
};

let slideCounter = 0;
export function newSlideId(): string {
  slideCounter += 1;
  return `slide-${Date.now().toString(36)}-${slideCounter.toString(36)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown, fallback: number): number {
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

export function readHexColor(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/iu.test(value) ? value.toUpperCase() : null;
}

export function readDeckSlide(value: unknown): DeckSlide | null {
  const item = record(value);
  if (typeof item.id !== "string" || item.id === "") return null;
  const media = record(item.media);
  const d = slideDefaults;
  return {
    background: readHexColor(item.background),
    clipStart: Math.max(0, finiteNumber(item.clipStart, d.clipStart)),
    ...(typeof item.clipEnd === "number" && Number.isFinite(item.clipEnd) && item.clipEnd > finiteNumber(item.clipStart, 0) ? { clipEnd: item.clipEnd } : {}),
    fit: oneOf(item.fit, ["fill", "fit"], d.fit),
    id: item.id,
    // Slides saved without the flag predate it and showed the logo.
    logo: typeof item.logo === "boolean" ? item.logo : true,
    media: typeof media.assetId === "string" ? { assetId: media.assetId } : null,
    mediaKind: oneOf(item.mediaKind, ["image", "video"], d.mediaKind),
    shade: clamp(finiteNumber(item.shade, d.shade), 0, 100),
    zoom: clamp(finiteNumber(item.zoom, d.zoom), 100, 300),
  };
}

export function createDeckSlide(): DeckSlide {
  return { ...slideDefaults, id: newSlideId() };
}

// The first slide of a fresh deck has a fixed id so a brand-new workspace is
// stable across reloads before anything is saved.
const firstSlide: DeckSlide = { ...slideDefaults, id: "slide-1" };

export type MediaAsset = Readonly<{
  assetKind: string;
  fileName: string;
  id: string;
  lifecycle?: string;
  mimeType: string;
  sourceTarget?: string;
}>;
export type PostaMediaAsset = MediaAsset;

/**
 * The deck, sanitized. Workspaces from v2 and earlier have no deck: their
 * uploaded slides become slides with the same ids, so text boxes keyed by
 * those ids carry over.
 */
export function readDeck(
  values: Readonly<Record<string, unknown>>,
  mediaAssets: readonly MediaAsset[] = [],
): Deck {
  const item = record(values[postaTargets.deck]);
  const slides = Array.isArray(item.slides)
    ? item.slides.map(readDeckSlide).filter((slide): slide is DeckSlide => slide !== null)
    : [];
  if (slides.length > 0) {
    return {
      background: readHexColor(item.background) ?? defaultBackground,
      format: oneOf(item.format, ["reel", "story", "carousel", "custom"], "carousel"),
      slides: slides.slice(0, maxSlides),
    };
  }
  const legacyRecords = new Map<string, Readonly<Record<string, unknown>>>();
  const legacyValue = values[postaTargets.media];
  if (Array.isArray(legacyValue)) {
    for (const entry of legacyValue) {
      const typed = record(entry);
      if (typeof typed.mediaId === "string") legacyRecords.set(typed.mediaId, typed);
    }
  }
  const legacy = mediaAssets
    .filter((asset) => asset.sourceTarget === postaTargets.media && asset.assetKind === "file" && asset.lifecycle !== "unavailable")
    .slice(0, maxSlides)
    .map((asset): DeckSlide => {
      const settings = readDeckSlide({ ...legacyRecords.get(asset.id), id: asset.id })!;
      return { ...settings, media: { assetId: asset.id }, mediaKind: getMediaKind(asset) };
    });
  // A new workspace starts as a Reel; slides uploaded before formats existed were carousel-sized.
  return { background: defaultBackground, format: legacy.length > 0 ? "carousel" : "reel", slides: legacy.length > 0 ? legacy : [firstSlide] };
}

export function setSlideCount(deck: Deck, count: number): Deck {
  const target = clamp(Math.round(count), 1, maxSlides);
  if (target === deck.slides.length) return deck;
  if (target < deck.slides.length) return { ...deck, slides: deck.slides.slice(0, target) };
  const added = Array.from({ length: target - deck.slides.length }, createDeckSlide);
  return { ...deck, slides: [...deck.slides, ...added] };
}

export function updateDeckSlide(deck: Deck, id: string, patch: Partial<Omit<DeckSlide, "id">>): Deck {
  return { ...deck, slides: deck.slides.map((slide) => (slide.id === id ? { ...slide, ...patch } : slide)) };
}

// --- Resolved slides --------------------------------------------------------

/** A deck slide with its media asset resolved, ready to draw. */
export type Slide = Readonly<{
  asset: MediaAsset | null;
  background: string;
  id: string;
  index: number;
  kind: MediaKind | null;
  settings: DeckSlide;
}>;

const videoExtensions = /\.(mp4|m4v|mov|webm|mkv)$/iu;

export function getMediaKind(asset: MediaAsset): MediaKind {
  if (asset.mimeType.startsWith("video/")) return "video";
  if (asset.mimeType.startsWith("image/")) return "image";
  return videoExtensions.test(asset.fileName) ? "video" : "image";
}

export function resolveSlides(deck: Deck, mediaAssets: readonly MediaAsset[]): Slide[] {
  const assets = new Map(mediaAssets.filter((asset) => asset.lifecycle !== "unavailable").map((asset) => [asset.id, asset]));
  return deck.slides.map((settings, index) => {
    const asset = settings.media ? (assets.get(settings.media.assetId) ?? null) : null;
    return {
      asset,
      background: settings.background ?? deck.background,
      id: settings.id,
      index,
      kind: asset ? getMediaKind(asset) : null,
      settings,
    };
  });
}

export function readSlides(values: Readonly<Record<string, unknown>>, mediaAssets: readonly MediaAsset[]): Slide[] {
  return resolveSlides(readDeck(values, mediaAssets), mediaAssets);
}

/** The slide the selection is on; the first slide when nothing is selected. */
export function readSelectedSlide(
  values: Readonly<Record<string, unknown>>,
  mediaAssets: readonly MediaAsset[],
): Slide | null {
  const slides = readSlides(values, mediaAssets);
  const selection = record(values[postaTargets.selection]);
  return slides.find((slide) => slide.id === selection.slideId) ?? slides[0] ?? null;
}

// --- Brand ------------------------------------------------------------------

export type BrandSettings = {
  colors: Record<TextColorRole, string>;
  logoAnchor: LogoAnchor;
  logoWidth: number;
  // Safe margin for snapping, the logo and new text boxes.
  margin: number;
};

export const brandDefaults: BrandSettings = {
  colors: { accent: "#FF5A36", dark: "#111111", light: "#FFFFFF" },
  logoAnchor: "top-right",
  logoWidth: 18,
  margin: 72,
};

export function readBrand(values: Readonly<Record<string, unknown>>): BrandSettings {
  const d = brandDefaults;
  return {
    colors: {
      accent: readHexColor(values[postaTargets.colorAccent]) ?? d.colors.accent,
      dark: readHexColor(values[postaTargets.colorDark]) ?? d.colors.dark,
      light: readHexColor(values[postaTargets.colorLight]) ?? d.colors.light,
    },
    logoAnchor: oneOf(
      values[postaTargets.logoAnchor],
      ["top-left", "top-center", "top-right", "center-left", "center", "center-right", "bottom-left", "bottom-center", "bottom-right"],
      d.logoAnchor,
    ),
    logoWidth: finiteNumber(values[postaTargets.logoWidth], d.logoWidth),
    margin: d.margin,
  };
}

export function findUploadedAsset(mediaAssets: readonly MediaAsset[], sourceTarget: string): MediaAsset | null {
  return mediaAssets.find((asset) => asset.sourceTarget === sourceTarget && asset.lifecycle !== "unavailable") ?? null;
}

export function colorOpacity(hex: string): number { return hex.length === 9 ? Math.round(parseInt(hex.slice(7), 16) / 255 * 100) : 100; }
export function withColorOpacity(hex: string, opacity: number): string {
  return hex.slice(0, 7) + (opacity >= 100 ? "" : Math.round(Math.max(0, opacity) / 100 * 255).toString(16).padStart(2, "0"));
}
