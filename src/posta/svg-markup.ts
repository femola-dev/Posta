// SVG markup helpers: sizing an SVG so it decodes as an image at a known
// size, and cleaning an SVG file the user uploads (Insert > Shapes > Custom
// SVG). Phosphor icons (phosphor.ts) are sized here too.

const rootTag = /<svg\b[^>]*>/u;

function readAttribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "u").exec(tag);
  return match ? (match[2] ?? match[3] ?? null) : null;
}

/** Width ÷ height from the root viewBox (or width/height); 1 when unknown. */
export function svgAspect(svg: string): number {
  const tag = rootTag.exec(svg)?.[0] ?? "";
  const box = readAttribute(tag, "viewBox")?.trim().split(/[\s,]+/u).map(Number);
  if (box && box.length === 4 && box[2]! > 0 && box[3]! > 0) return box[2]! / box[3]!;
  const width = Number.parseFloat(readAttribute(tag, "width") ?? "");
  const height = Number.parseFloat(readAttribute(tag, "height") ?? "");
  return width > 0 && height > 0 ? width / height : 1;
}

/**
 * Gives the root <svg> an explicit pixel size (longest side `size`), so it
 * decodes as an image at a known size instead of "1em" or 300×150.
 */
export function sizeSvg(svg: string, size = 512): string {
  const tag = rootTag.exec(svg)?.[0];
  if (!tag) return svg;
  const aspect = svgAspect(svg);
  const width = Math.round(aspect >= 1 ? size : size * aspect);
  const height = Math.round(aspect >= 1 ? size / aspect : size);
  let next = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gu, "");
  // Keep the drawing's coordinates when sizing an SVG that had none.
  if (!readAttribute(tag, "viewBox")) {
    const w = Number.parseFloat(readAttribute(tag, "width") ?? "");
    const h = Number.parseFloat(readAttribute(tag, "height") ?? "");
    if (w > 0 && h > 0) next = next.replace(/^<svg\b/u, `<svg viewBox="0 0 ${w} ${h}"`);
  }
  next = next.replace(/^<svg\b/u, `<svg width="${width}" height="${height}"`);
  return svg.replace(tag, next);
}

export const maxSvgBytes = 300_000;

/**
 * An SVG file the user uploaded (Insert > Shapes > Custom SVG), cleaned up:
 * scripts, event handlers, external links and embedded HTML are removed (it
 * is drawn as an image, so they wouldn't run anyway; this keeps the saved
 * markup inert). Returns null for anything that isn't an SVG.
 */
export function cleanSvgFile(text: string): string | null {
  if (text.length > maxSvgBytes) return null;
  const start = text.search(/<svg[\s>]/u);
  if (start < 0) return null;
  const end = text.lastIndexOf("</svg>");
  if (end < start) return null;
  const svg = text.slice(start, end + "</svg>".length)
    .replace(/<script\b[\s\S]*?<\/script\s*>/giu, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/giu, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/giu, "")
    .replace(/\s(?:xlink:)?href\s*=\s*("(?!#|data:image\/)[^"]*"|'(?!#|data:image\/)[^']*')/giu, "");
  // An SVG without its namespace doesn't decode as an image.
  const withNamespace = /\sxmlns\s*=/u.test(rootTag.exec(svg)?.[0] ?? "")
    ? svg
    : svg.replace(/^<svg\b/u, '<svg xmlns="http://www.w3.org/2000/svg"');
  return sizeSvg(withNamespace);
}
