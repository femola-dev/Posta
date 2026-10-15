// Icons from Iconify (https://iconify.design/docs/api/): 200,000+ open-source
// icons in 150+ sets, searched and fetched from the public Iconify API. An
// inserted icon saves its SVG markup in the slide, so it renders and exports
// without the network afterwards. The API is free to use; each set has its
// own license, shown on hover in the picker.

// The public API and its two backup hosts (each serves half of the servers).
export const iconifyHosts = ["https://api.iconify.design", "https://api.simplesvg.com", "https://api.unisvg.com"] as const;

// The host that answered last; later requests start there.
let preferredHost = 0;

export type IconSet = Readonly<{
  license: string | null;
  name: string;
  // A palette set draws its own colors (emoji, flags); the color picker
  // leaves them alone.
  palette: boolean;
}>;

export type IconSearch = Readonly<{
  // Full names, "prefix:name".
  icons: readonly string[];
  // More results exist beyond this page.
  more: boolean;
  sets: Readonly<Record<string, IconSet>>;
}>;

/** "mdi:heart-outline" → { prefix: "mdi", name: "heart-outline" }. */
export function parseIconName(full: string): Readonly<{ name: string; prefix: string }> | null {
  const match = /^([a-z0-9]+(?:-[a-z0-9]+)*):([a-z0-9]+(?:[-_][a-z0-9]+)*)$/u.exec(full);
  return match ? { name: match[2]!, prefix: match[1]! } : null;
}

export function iconSvgPath(full: string): string | null {
  const parsed = parseIconName(full);
  return parsed ? `/${parsed.prefix}/${parsed.name}.svg` : null;
}

/** The preview image for the picker (currentColor draws black in an <img>; the picker masks it). */
export function iconPreviewUrl(full: string): string | null {
  const path = iconSvgPath(full);
  return path ? `${iconifyHosts[preferredHost]}${path}` : null;
}

/**
 * Fetches from the preferred host, falling back to the backup hosts when one
 * fails or doesn't answer in time.
 */
async function iconifyFetch(path: string, signal?: AbortSignal): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < iconifyHosts.length; attempt += 1) {
    const host = (preferredHost + attempt) % iconifyHosts.length;
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 6000);
    const onAbort = () => timeout.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const response = await fetch(`${iconifyHosts[host]}${path}`, { signal: timeout.signal });
      if (response.ok) {
        preferredHost = host;
        return response;
      }
      // 404 is an answer (no such icon or search off), not a host failure.
      if (response.status === 404 || response.status === 400) return response;
      lastError = new Error(`Iconify answered ${response.status}.`);
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Couldn't reach Iconify.");
}

/** Reads one search response; exported for tests. */
export function readIconSearch(value: unknown, limit: number): IconSearch {
  const record = (input: unknown) => (typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {});
  const body = record(value);
  const icons = Array.isArray(body.icons) ? body.icons.filter((icon): icon is string => typeof icon === "string" && parseIconName(icon) !== null) : [];
  const sets: Record<string, IconSet> = {};
  for (const [prefix, raw] of Object.entries(record(body.collections))) {
    const info = record(raw);
    const license = record(info.license);
    sets[prefix] = {
      license: typeof license.title === "string" ? license.title : null,
      name: typeof info.name === "string" ? info.name : prefix,
      palette: info.palette === true,
    };
  }
  // Iconify returns exactly `limit` icons when there are more.
  return { icons, more: icons.length >= limit, sets };
}

export async function searchIcons(
  query: string,
  { limit = 64, prefix, signal }: Readonly<{ limit?: number; prefix?: string; signal?: AbortSignal }> = {},
): Promise<IconSearch> {
  const params = new URLSearchParams({ limit: String(Math.min(999, Math.max(32, limit))), query });
  if (prefix) params.set("prefix", prefix);
  const response = await iconifyFetch(`/search?${params}`, signal);
  if (!response.ok) return { icons: [], more: false, sets: {} };
  return readIconSearch(await response.json(), limit);
}

/** The icon's SVG markup, sized for crisp drawing at any slide size. */
export async function fetchIconSvg(full: string, signal?: AbortSignal): Promise<string> {
  const path = iconSvgPath(full);
  if (!path) throw new Error(`"${full}" is not an Iconify icon name.`);
  const response = await iconifyFetch(path, signal);
  if (!response.ok) throw new Error(`Iconify has no icon "${full}".`);
  const svg = await response.text();
  if (!/^\s*<svg[\s>]/u.test(svg)) throw new Error(`Iconify sent something that isn't an SVG for "${full}".`);
  return sizeSvg(svg);
}

// --- SVG markup ----------------------------------------------------------------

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

// --- Icon styles ---------------------------------------------------------------

export type IconStyle = "fill" | "line" | "duotone";

const duotoneWords = /(^|[-_])(duotone|twotone|duo)([-_]|$)/u;
const lineWords = /(^|[-_])(outline|outlined|line|linear|light|thin|stroke)([-_]|$)/u;
const fillWords = /(^|[-_])(fill|filled|solid|bold|glyph)([-_]|$)/u;

/**
 * Narrows a search to one style. Iconify's search understands "style:fill"
 * and "style:stroke" (set-level, so it lets some outline icons through);
 * duotone has no keyword, so it is searched for by name.
 */
export function styleQuery(query: string, style: IconStyle): string {
  return style === "duotone" ? `${query} duotone` : `${query} style:${style === "fill" ? "fill" : "stroke"}`;
}

/** Whether an icon's name fits the style (names without a style word fit fill and line). */
export function matchesIconStyle(full: string, style: IconStyle): boolean {
  const name = parseIconName(full)?.name ?? full;
  if (style === "duotone") return duotoneWords.test(name);
  if (duotoneWords.test(name)) return false;
  return style === "fill" ? !lineWords.test(name) : !fillWords.test(name);
}

/** Browse a family before typing a search (Iconify collection endpoint). */
export async function browseIconSet(prefix: string, limit: number, signal?: AbortSignal): Promise<IconSearch> {
  const response = await iconifyFetch(`/collection?prefix=${encodeURIComponent(prefix)}&info=true`, signal);
  if (!response.ok) throw new Error("Couldn't load this icon family.");
  const body = await response.json();
  const names: unknown[] = [...(body.uncategorized ?? []), ...Object.values(body.categories ?? {}).flat()];
  const icons = [...new Set(names.filter((name): name is string => typeof name === "string"))].map(name => `${prefix}:${name}`);
  const info = body.info ?? {};
  return { icons: icons.slice(0, limit), more: icons.length > limit, sets: { [prefix]: {
    name: info.name ?? prefix, license: info.license?.title ?? null, palette: info.palette === true,
  } } };
}

const svgCache = new Map<string, Promise<string>>();
export function cachedIconSvg(full: string): Promise<string> {
  let promise = svgCache.get(full);
  if (!promise) {
    promise = fetchIconSvg(full).catch(error => { svgCache.delete(full); throw error; });
    svgCache.set(full, promise);
  }
  return promise;
}
