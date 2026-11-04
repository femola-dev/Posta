// Small thumbnails for the media library, made once per file and kept for the
// session: a 96 px JPEG instead of the full photo, and a still of the first
// frame instead of a <video> element per video.

import { useEffect, useState } from "react";

import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";

import { ClipDecoder } from "../posta/clip-decoder";
import { getMediaKind, type MediaAsset } from "../posta/slide-model";

const size = 96;
// Object URLs of finished thumbnails by stored file (the same file uploaded
// twice shares one). null: the file couldn't be read.
const thumbnails = new Map<string, Promise<string | null>>();

function square(source: CanvasImageSource, width: number, height: number): Promise<string | null> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx || width <= 0 || height <= 0) return Promise.resolve(null);
  // Cover: crop the middle square.
  const side = Math.min(width, height);
  ctx.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null), "image/jpeg", 0.8));
}

async function imageThumbnail(blob: Blob): Promise<string | null> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await square(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function videoThumbnail(blob: Blob): Promise<string | null> {
  const clip = await ClipDecoder.open(blob);
  try {
    await clip.seek(0);
    const frame = clip.frame;
    return frame ? await square(frame, frame.displayWidth, frame.displayHeight) : null;
  } finally {
    clip.close();
  }
}

type Resolve = (ref: string, options: Readonly<{ signal: AbortSignal }>) => Promise<Blob | null>;

function thumbnailFor(asset: MediaAsset & { resourceRef?: string }, resolve: Resolve | undefined): Promise<string | null> {
  const key = asset.resourceRef ?? asset.id;
  let pending = thumbnails.get(key);
  if (!pending) {
    pending = (async () => {
      if (!resolve || !asset.resourceRef) return null;
      const blob = await resolve(asset.resourceRef, { signal: new AbortController().signal });
      if (!blob) return null;
      return getMediaKind(asset) === "image" ? imageThumbnail(blob) : videoThumbnail(blob);
    })().catch(() => null);
    thumbnails.set(key, pending);
  }
  return pending;
}

/** Releases the thumbnails of files no longer in the library (their object URLs). */
export function pruneMediaThumbnails(assets: readonly (MediaAsset & { resourceRef?: string })[]): void {
  const keep = new Set(assets.map((asset) => asset.resourceRef ?? asset.id));
  for (const [key, pending] of thumbnails) {
    if (keep.has(key)) continue;
    thumbnails.delete(key);
    void pending.then((url) => { if (url) URL.revokeObjectURL(url); });
  }
}

export function MediaThumbnail({ asset }: Readonly<{ asset: MediaAsset }>) {
  const coordinator = useToolcraftSourceAssetCoordinator();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void thumbnailFor(asset, coordinator.resolveResource).then((next) => live && setUrl(next));
    return () => {
      live = false;
    };
  }, [asset, coordinator]);
  return url ? <img src={url} alt="" loading="lazy" decoding="async" /> : null;
}

/** A stored photo's or video's size in pixels, or null when it can't be read. */
export async function mediaAssetSize(asset: MediaAsset & { resourceRef?: string }, resolve: Resolve | undefined): Promise<{ height: number; width: number } | null> {
  if (!resolve || !asset.resourceRef) return null;
  try {
    const blob = await resolve(asset.resourceRef, { signal: new AbortController().signal });
    if (!blob) return null;
    if (getMediaKind(asset) === "image") {
      const bitmap = await createImageBitmap(blob);
      const size = { height: bitmap.height, width: bitmap.width };
      bitmap.close();
      return size;
    }
    const clip = await ClipDecoder.open(blob);
    try {
      await clip.seek(0);
      const frame = clip.frame;
      return frame ? { height: frame.displayHeight, width: frame.displayWidth } : null;
    } finally {
      clip.close();
    }
  } catch {
    return null;
  }
}
