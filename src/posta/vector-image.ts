import type { VectorElement } from "./layout";

/** Icons are saved as library SVG markup, then tinted at render time. */
export function vectorImageUrl(vector: VectorElement): string | null {
  if (!vector.svg) return null;
  const svg = vector.svg.replaceAll("currentColor", vector.color);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
