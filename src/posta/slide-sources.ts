// Resolves everything one slide frame needs (fonts, logo, media) before it is
// drawn. Export awaits these; it fails loudly instead of drawing a fallback
// font or a blank frame.

import { withExportClip } from "./clip-decoder";
import { ensureFontsReady } from "./font-library";
import { frameDrawable, getPresentationUrl, imageDrawable, loadImage } from "./media-resources";
import type { DrawableSource } from "./render-slide";
import type { SlideLayout } from "./layout";
import { clipTime } from "./media-frame";
import { vectorImageUrl } from "./vector-image";
import {
  findUploadedAsset,
  getMediaKind,
  postaTargets,
  type PostaMediaAsset,
  type Slide,
} from "./slide-model";

function requireUrl(asset: PostaMediaAsset, what: string): string {
  const url = getPresentationUrl(asset.id);
  if (!url) {
    throw new Error(`${what} "${asset.fileName}" is still loading. Try the export again in a moment.`);
  }
  return url;
}

/** Waits for every font the slide's text boxes use. */
export async function resolveSlideFonts(
  mediaAssets: readonly PostaMediaAsset[],
  layout: SlideLayout,
): Promise<void> {
  const used = layout.texts
    .filter((box) => box.family && box.text.trim() !== "")
    .map((box) => ({ face: box.fontFace, family: box.family!, source: box.fontSource, style: box.fontStyle, weight: box.fontWeight }));
  await ensureFontsReady(mediaAssets, used);
}

export async function resolveLogo(
  mediaAssets: readonly PostaMediaAsset[],
): Promise<DrawableSource | null> {
  const asset = findUploadedAsset(mediaAssets, postaTargets.logo);
  if (!asset) return null;
  return imageDrawable(await loadImage(requireUrl(asset, "Logo")));
}

/** Every logo file the slide's placed logos use, by asset id. */
export async function resolveLogos(
  mediaAssets: readonly PostaMediaAsset[],
  layout: SlideLayout,
): Promise<ReadonlyMap<string, DrawableSource>> {
  const ids = [...new Set((layout.logos ?? []).map((item) => item.assetId))];
  const entries = await Promise.all(ids.map(async (id) => {
    const asset = mediaAssets.find((item) => item.id === id && item.lifecycle !== "unavailable");
    // A placed logo whose file was removed is skipped, like in the editor.
    if (!asset) return null;
    const source = imageDrawable(await loadImage(requireUrl(asset, "Logo")));
    if (!source) throw new Error(`Logo "${asset.fileName}" could not be decoded.`);
    return [id, source] as const;
  }));
  return new Map(entries.filter((entry): entry is NonNullable<typeof entry> => entry !== null));
}

export async function resolveSlideMedia(
  slide: Slide,
  timelineSeconds: number,
  signal: AbortSignal,
): Promise<DrawableSource | null> {
  const asset = slide.asset;
  if (!asset) return null;
  const url = requireUrl(asset, "Slide media");
  if (slide.kind === "image") {
    return imageDrawable(await loadImage(url));
  }
  return withExportClip(url, `slide:${slide.id}`, async (clip) => {
    await clip.seek(clipTime(slide.settings.clipStart, slide.settings.clipEnd, timelineSeconds), signal);
    const frame = clip.frame;
    if (!frame) throw new Error(`Video "${asset.fileName}" has no frame at this time.`);
    return frameDrawable(frame, clip.info.rotation);
  });
}

export async function resolveFramedMedia(
  layout: SlideLayout, assets: readonly PostaMediaAsset[], time: number, signal: AbortSignal,
) {
  return Promise.all((layout.mediaFrames ?? []).map(async (item) => {
    const asset = assets.find((asset) => asset.id === item.assetId);
    if (!asset) throw new Error("A media frame's file is missing. Replace or delete it before exporting.");
    const url = requireUrl(asset, "Media frame");
    if (getMediaKind(asset) === "image") {
      const source = imageDrawable(await loadImage(url));
      if (!source) throw new Error(`Image "${asset.fileName}" could not be decoded.`);
      return { item, source };
    }
    // Each frame has its own decoder, so one clip placed twice yields two
    // frames that stay open until this export frame is drawn.
    return withExportClip(url, `frame:${item.id}`, async (clip) => {
      await clip.seek(clipTime(item.clipStart, item.clipEnd, time), signal);
      if (!clip.frame) throw new Error(`Video "${asset.fileName}" has no frame at this time.`);
      const source = frameDrawable(clip.frame, clip.info.rotation);
      if (!source) throw new Error(`Video "${asset.fileName}" has an invalid frame.`);
      return { item, source };
    });
  }));
}

export async function resolveVectorSources(layout: SlideLayout): Promise<ReadonlyMap<string, DrawableSource>> {
  const entries = await Promise.all((layout.vectors ?? []).map(async (vector) => {
    const url = vectorImageUrl(vector);
    if (!url) return null;
    const image = await loadImage(url);
    const source = imageDrawable(image);
    if (!source) throw new Error(`Icon "${vector.shape}" could not be decoded.`);
    return [vector.id, source] as const;
  }));
  return new Map(entries.filter((entry): entry is NonNullable<typeof entry> => entry !== null));
}
