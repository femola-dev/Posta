// Export all slides: every slide on the canvas, in order, as its own file —
// a video for slides that show a clip (as the slide's video or in a media
// frame), an image for the rest — named posta-01.png, posta-02.mp4, … and
// saved as one zip. Single-slide exports use the same names, so slide 2
// exported alone is the same posta-02.png as in the zip. Pure functions; the
// app wiring is src/app/export-all.ts.


import { readSlideLayout, type SlideLayout } from "./layout";
import { getMediaKind, postaTargets, readSelectedSlide, readSlides, type MediaAsset, type Slide } from "./slide-model";

export type SlideExportKind = "image" | "video";

/** Video when the slide plays a clip, as its own media or in a media frame. */
export function slideExportKind(slide: Slide, layout: SlideLayout, mediaAssets: readonly MediaAsset[]): SlideExportKind {
  if (slide.kind === "video") return "video";
  const framedVideo = (layout.mediaFrames ?? []).some((frame) => {
    const asset = mediaAssets.find((item) => item.id === frame.assetId);
    return asset ? getMediaKind(asset) === "video" : false;
  });
  return framedVideo ? "video" : "image";
}

/** posta-01, posta-02, …: zero-padded so files sort in slide order. */
export function slideBaseFileName(index: number, slideCount: number): string {
  const digits = Math.max(2, String(Math.max(1, slideCount)).length);
  return `posta-${String(index + 1).padStart(digits, "0")}`;
}

/** The base name for exporting the selected slide (the first when nothing is selected). */
export function selectedSlideBaseFileName(values: Readonly<Record<string, unknown>>, mediaAssets: readonly MediaAsset[]): string {
  const count = readSlides(values, mediaAssets).length;
  return slideBaseFileName(readSelectedSlide(values, mediaAssets)?.index ?? 0, count);
}

export type SlideExportPlanItem = Readonly<{
  baseFileName: string;
  kind: SlideExportKind;
  slide: Slide;
}>;

/** Every slide, in canvas order, with its file name and kind. */
export function planSlideExports(values: Readonly<Record<string, unknown>>, mediaAssets: readonly MediaAsset[]): SlideExportPlanItem[] {
  const slides = readSlides(values, mediaAssets);
  return slides.map((slide) => ({
    baseFileName: slideBaseFileName(slide.index, slides.length),
    kind: slideExportKind(slide, readSlideLayout(values[postaTargets.layout], slide.id), mediaAssets),
    slide,
  }));
}

/** The editor values with only `slideId` selected, so export draws that slide. */
export function valuesForSlide(values: Readonly<Record<string, unknown>>, slideId: string): Record<string, unknown> {
  return { ...values, [postaTargets.selection]: { element: "slide", slideId } };
}

export type ZipEntry = Readonly<{ bytes: Uint8Array; name: string }>;

/** One zip, entries in the given order. Stored, not compressed: PNG and MP4 already are. */
export async function zipFiles(entries: readonly ZipEntry[]): Promise<Uint8Array> {
  // The zip writer loads with the first All slides export, not with the editor.
  const { zipSync } = await import("fflate");
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const entry of entries) files[entry.name] = [entry.bytes, { level: 0 }];
  return zipSync(files);
}
