// Resolves everything one slide frame needs (fonts, logo, media) before it is
// drawn. Export awaits these; it fails loudly instead of drawing a fallback
// font or a blank frame.

import { openClip } from "./clip-decoder";
import { ensureFontsReady } from "./font-library";
import { frameDrawable, getPresentationUrl, imageDrawable, loadImage } from "./media-resources";
import type { DrawableSource } from "./render-slide";
import type { SlideLayout } from "./layout";
import {
  findUploadedAsset,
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
  const clip = await openClip(url, "export");
  await clip.seek(slide.settings.clipStart + timelineSeconds, signal);
  const frame = clip.frame;
  if (!frame) throw new Error(`Video "${asset.fileName}" has no frame at this time.`);
  return frameDrawable(frame, clip.info.rotation);
}
