// Export GIF: every slide on the canvas, in order, as one animated GIF. Each
// slide is drawn by the same renderSlide as the preview and image export (at
// its clip start for video), scaled to the GIF width in Settings > GIF
// settings, and encoded with gifenc using its own 256-color palette.

import { GIFEncoder, applyPalette, quantize } from "gifenc";

import type { ToolcraftPanelActionContext } from "@/toolcraft/runtime/react/controls-panel/actions/controls-panel-actions";

import { readSelection, readSlideLayout, selectedSlideIds } from "../posta/layout";
import { renderSlide } from "../posta/render-slide";
import { readBrand, readDeck, resolveSlides, postaTargets, type PostaMediaAsset } from "../posta/slide-model";
import { resolveFramedMedia, resolveLogo, resolveLogos, resolveSlideFonts, resolveSlideMedia, resolveVectorSources } from "../posta/slide-sources";

export type GifSettings = Readonly<{ loop: boolean; seconds: number; width: number }>;

export function readGifSettings(values: Readonly<Record<string, unknown>>): GifSettings {
  const seconds = Number(values["export.gif.seconds"]);
  const width = Number.parseInt(String(values["export.gif.width"] ?? "720"), 10);
  return {
    loop: values["export.gif.loop"] !== false,
    seconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(30, seconds) : 2,
    width: [540, 720, 1080].includes(width) ? width : 720,
  };
}

/** Builds the GIF's bytes; exported for tests. */
export async function encodeDeckGif(
  state: ToolcraftPanelActionContext["state"],
  onProgress: (progress: number) => void = () => undefined,
  signal: AbortSignal = new AbortController().signal,
): Promise<Uint8Array> {
  const assets = state.mediaAssets as readonly PostaMediaAsset[];
  const ids = selectedSlideIds(readSelection(state.values[postaTargets.selection]));
  const allSlides = resolveSlides(readDeck(state.values, assets), assets);
  const chosen = allSlides.filter(slide => ids.includes(slide.id));
  const slides = chosen.length ? chosen : allSlides;
  const settings = readGifSettings(state.values);
  const brand = readBrand(state.values);
  const size = state.canvas.size;
  const width = Math.round(settings.width);
  const height = Math.round(width * size.height / size.width);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't draw the GIF frames.");
  const gif = GIFEncoder();
  for (const [index, slide] of slides.entries()) {
    const layout = readSlideLayout(state.values[postaTargets.layout], slide.id);
    const [, logo, logos, media, framedMedia, vectorSources] = await Promise.all([
      resolveSlideFonts(assets, layout),
      slide.settings.logo ? resolveLogo(assets) : null,
      resolveLogos(assets, layout),
      resolveSlideMedia(slide, 0, signal),
      resolveFramedMedia(layout, assets, 0, signal),
      resolveVectorSources(layout),
    ]);
    signal.throwIfAborted();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(width / size.width, 0, 0, height / size.height, 0, 0);
    renderSlide(ctx, { height: size.height, width: size.width, x: 0, y: 0 }, { brand, framedMedia, layout, logo, logos, media, slide, vectorSources });
    const { data } = ctx.getImageData(0, 0, width, height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, {
      delay: Math.round(settings.seconds * 1000),
      palette,
      // The loop flag is written with the first frame: 0 forever, -1 once.
      ...(index === 0 ? { repeat: settings.loop ? 0 : -1 } : {}),
    });
    onProgress((index + 1) / slides.length);
    // Let the progress bar paint (and Cancel export land) between frames.
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
  }
  gif.finish();
  return gif.bytes();
}

/**
 * The Export GIF footer action. It runs as an export job, so the footer shows
 * its progress and Cancel export stops it (nothing is saved then).
 */
export async function exportDeckGif(context: ToolcraftPanelActionContext): Promise<void> {
  const job = context.exportArtifacts(async ({ reportProgress, signal }) => {
    reportProgress(0, "Exporting GIF");
    const bytes = await encodeDeckGif(context.state, (progress) => reportProgress(progress * 0.98, "Exporting GIF"), signal);
    signal.throwIfAborted();
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/gif" }));
    try {
      const link = document.createElement("a");
      link.download = "posta-carousel.gif";
      link.href = url;
      document.body.append(link);
      link.click();
      link.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    reportProgress(1);
  });
  if (!job) {
    context.reportFeedback({ code: "export-busy", message: "An export is already in progress." });
    return;
  }
  await job;
}
