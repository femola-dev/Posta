// Browser-side loading for uploaded slide media, brand fonts and the logo.
// The runtime owns the bytes; the preview publishes the runtime presentation
// URLs here so the export renderer can reach the same files.

import type { DrawableSource } from "./render-slide";

const presentationUrls = new Map<string, string>();
const urlListeners = new Set<() => void>();

export function publishPresentationUrls(urls: ReadonlyMap<string, string>): void {
  let changed = urls.size !== presentationUrls.size;
  for (const [id, url] of urls) {
    if (presentationUrls.get(id) !== url) changed = true;
  }
  if (!changed) return;
  presentationUrls.clear();
  for (const [id, url] of urls) presentationUrls.set(id, url);
  evictUnpublishedImages();
  for (const listener of urlListeners) listener();
}

export function getPresentationUrl(mediaId: string): string | null {
  return presentationUrls.get(mediaId) ?? null;
}

export function subscribePresentationUrls(listener: () => void): () => void {
  urlListeners.add(listener);
  return () => urlListeners.delete(listener);
}

// --- Images -----------------------------------------------------------------

const imageLoads = new Map<string, Promise<HTMLImageElement>>();
const loadedImages = new Map<string, HTMLImageElement>();
// Images from other URLs (icon SVGs as data URLs) are kept for the most
// recently used few; Map order is the use order.
const maxOtherImages = 64;

function forgetImage(url: string): void {
  imageLoads.delete(url);
  loadedImages.delete(url);
}

// A file's object URL is revoked once nothing uses it; its decoded image goes too.
function evictUnpublishedImages(): void {
  const published = new Set(presentationUrls.values());
  for (const url of [...imageLoads.keys()]) {
    if (url.startsWith("blob:") && !published.has(url)) forgetImage(url);
  }
}

function touchImage(url: string): void {
  if (url.startsWith("blob:")) return;
  const load = imageLoads.get(url);
  if (!load) return;
  imageLoads.delete(url);
  imageLoads.set(url, load);
  let others = 0;
  for (const key of imageLoads.keys()) if (!key.startsWith("blob:")) others += 1;
  for (const key of imageLoads.keys()) {
    if (others <= maxOtherImages) break;
    if (key.startsWith("blob:")) continue;
    forgetImage(key);
    others -= 1;
  }
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  let load = imageLoads.get(url);
  if (load) {
    touchImage(url);
  } else {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    const current: Promise<HTMLImageElement> = image.decode().then(() => {
      if (imageLoads.get(url) === current) loadedImages.set(url, image);
      return image;
    });
    load = current;
    load.catch(() => { if (imageLoads.get(url) === current) imageLoads.delete(url); });
    imageLoads.set(url, load);
    touchImage(url);
  }
  return load;
}

export function getLoadedImage(url: string): HTMLImageElement | null {
  return loadedImages.get(url) ?? null;
}

export function imageDrawable(image: HTMLImageElement): DrawableSource | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  return width > 0 && height > 0 ? { height, source: image, width } : null;
}

// --- Video ------------------------------------------------------------------

export function frameDrawable(
  frame: VideoFrame,
  rotation: 0 | 90 | 180 | 270,
): DrawableSource {
  const sideways = rotation === 90 || rotation === 270;
  return {
    height: sideways ? frame.displayWidth : frame.displayHeight,
    rotation,
    source: frame,
    width: sideways ? frame.displayHeight : frame.displayWidth,
  };
}
