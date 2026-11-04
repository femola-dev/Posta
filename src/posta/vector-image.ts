import type { VectorElement } from "./layout";

// Paint values other than currentColor/none/transparent: such an SVG has its
// own colours and is decoded per colour; one painted only in currentColor is
// decoded once in black and recoloured when drawn (render-slide.ts).
const ownPaint = /(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*(?!currentColor|none|transparent|inherit)[#a-z(]/iu;

/** Whether the icon is drawn by recolouring one black decode. */
export function vectorRecolors(vector: VectorElement): boolean {
  return !!vector.svg && vector.svg.includes("currentColor") && !ownPaint.test(vector.svg);
}

// Video and GIF export ask for every vector's URL on every frame; the same
// markup and colour always give the same URL, so build it once.
const urls = new Map<string, string>();
const maxUrls = 256;

/** Icons are saved as library SVG markup, then tinted at render time. */
export function vectorImageUrl(vector: VectorElement): string | null {
  if (!vector.svg) return null;
  const color = vectorRecolors(vector) ? "#000" : vector.color;
  const key = `${color}\n${vector.svg}`;
  let url = urls.get(key);
  if (url === undefined) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(vector.svg.replaceAll("currentColor", color))}`;
    if (urls.size >= maxUrls) urls.delete(urls.keys().next().value!);
    urls.set(key, url);
  }
  return url;
}
