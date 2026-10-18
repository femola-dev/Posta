import type { VectorElement } from "./layout";

// Paint values other than currentColor/none/transparent: such an SVG has its
// own colours and is decoded per colour; one painted only in currentColor is
// decoded once in black and recoloured when drawn (render-slide.ts).
const ownPaint = /(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*(?!currentColor|none|transparent|inherit)[#a-z(]/iu;

/** Whether the icon is drawn by recolouring one black decode. */
export function vectorRecolors(vector: VectorElement): boolean {
  return !!vector.svg && vector.svg.includes("currentColor") && !ownPaint.test(vector.svg);
}

/** Icons are saved as library SVG markup, then tinted at render time. */
export function vectorImageUrl(vector: VectorElement): string | null {
  if (!vector.svg) return null;
  const svg = vector.svg.replaceAll("currentColor", vectorRecolors(vector) ? "#000" : vector.color);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
