// Fonts installed on this computer, read through Chrome's Local Font Access
// API (window.queryLocalFonts). Listing reads only names; a face is registered
// with the browser (as a `local()` FontFace) the first time a text box uses it,
// so a Mac with 1,500 fonts costs nothing until one is picked.
//
// Chrome asks for permission once per site. Frozen builds open on 127.0.0.1,
// a different site, so they ask separately.
//
// Reading the list is slow on a Mac with thousands of fonts (about 12 s for
// 3,500), so the last list is kept in localStorage: once permission is granted
// the picker shows it at once while Chrome reads the current list behind it.

import { useSyncExternalStore } from "react";

import { readFaceProperties, weightFromName } from "./font-files";

export type InstalledFace = Readonly<{
  fullName: string;
  postscriptName: string;
  style: "normal" | "italic";
  // The face's own style name on this Mac, e.g. "Condensed Bold" or "Book".
  styleName: string;
  // True once weight, width and italic were read from the font file itself
  // (until then they are inferred from the style name).
  verified: boolean;
  weight: number;
  // OS/2 width class: 5 is normal, lower is condensed, higher is expanded.
  width: number;
}>;

export type InstalledFamily = Readonly<{
  faces: readonly InstalledFace[];
  family: string;
}>;

export type InstalledFontsState = Readonly<{
  error: string | null;
  families: readonly InstalledFamily[];
  status: "unsupported" | "idle" | "loading" | "ready" | "denied" | "error";
}>;

/** The subset of the browser's FontData that Posta reads. */
export type LocalFontData = Readonly<{
  blob?: () => Promise<Blob>;
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
}>;

type LocalFontWindow = Window & { queryLocalFonts?: () => Promise<readonly LocalFontData[]> };

const widthWords: readonly (readonly [RegExp, number])[] = [
  [/ultra[\s-]?condensed|ultra[\s-]?compressed/iu, 1],
  [/extra[\s-]?condensed|extra[\s-]?compressed/iu, 2],
  [/semi[\s-]?condensed/iu, 4],
  [/condensed|compressed|narrow/iu, 3],
  [/semi[\s-]?expanded/iu, 6],
  [/ultra[\s-]?expanded/iu, 9],
  [/extra[\s-]?expanded/iu, 8],
  [/expanded|extended|wide/iu, 7],
];

function widthFromName(name: string): number {
  for (const [pattern, width] of widthWords) if (pattern.test(name)) return width;
  return 5;
}

/** Regular width first, then lighter to heavier, upright before italic. */
export function compareFaces(a: InstalledFace, b: InstalledFace): number {
  return (
    Math.abs(a.width - 5) - Math.abs(b.width - 5) ||
    a.width - b.width ||
    a.weight - b.weight ||
    a.style.localeCompare(b.style) ||
    a.styleName.localeCompare(b.styleName)
  );
}

/**
 * Groups the browser's flat face list into families. Every face is kept, even
 * when two share a weight (Avenir's Book and Roman, Helvetica Neue's Bold and
 * Condensed Bold): each is its own choice in the Weight menu.
 */
export function groupInstalledFonts(fonts: readonly LocalFontData[]): InstalledFamily[] {
  const byFamily = new Map<string, Map<string, InstalledFace>>();
  for (const font of fonts) {
    if (!font.family || !font.postscriptName) continue;
    const faces = byFamily.get(font.family) ?? new Map<string, InstalledFace>();
    faces.set(font.postscriptName, {
      fullName: font.fullName,
      postscriptName: font.postscriptName,
      style: /italic|oblique/iu.test(font.style) ? "italic" : "normal",
      styleName: font.style || "Regular",
      verified: false,
      weight: weightFromName(font.style),
      width: widthFromName(font.style),
    });
    byFamily.set(font.family, faces);
  }
  return [...byFamily.entries()]
    .map(([family, faces]) => ({ faces: [...faces.values()].sort(compareFaces), family }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

const listeners = new Set<() => void>();
let state: InstalledFontsState = {
  error: null,
  families: [],
  status: typeof window !== "undefined" && typeof (window as LocalFontWindow).queryLocalFonts === "function" ? "idle" : "unsupported",
};

const fontData = new Map<string, LocalFontData>();
const inspections = new Map<string, Promise<void>>();
// Families picked so far: read again once the current font files are in.
const inspected = new Set<string>();

function setState(next: InstalledFontsState): void {
  state = next;
  for (const listener of listeners) listener();
}

// --- The saved list -----------------------------------------------------------

const cacheKey = "posta:installed-fonts:v1";

// [postscriptName, fullName, styleName, weight, width, italic, verified]
type CachedFace = [string, string, string, number, number, 0 | 1, 0 | 1];
type CachedFamily = [string, CachedFace[]];

/** The list in the compact form it is saved in; exported for tests. */
export function packFamilies(families: readonly InstalledFamily[]): CachedFamily[] {
  return families.map((entry) => [
    entry.family,
    entry.faces.map((face): CachedFace => [face.postscriptName, face.fullName, face.styleName, face.weight, face.width, face.style === "italic" ? 1 : 0, face.verified ? 1 : 0]),
  ]);
}

/** Reads a saved list back; anything malformed reads as no list. */
export function unpackFamilies(value: unknown): InstalledFamily[] | null {
  if (!Array.isArray(value)) return null;
  const families: InstalledFamily[] = [];
  for (const entry of value) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string" || !Array.isArray(entry[1])) return null;
    const faces: InstalledFace[] = [];
    for (const face of entry[1] as unknown[]) {
      if (!Array.isArray(face) || face.length !== 7) return null;
      const [postscriptName, fullName, styleName, weight, width, italic, verified] = face as unknown[];
      if (typeof postscriptName !== "string" || typeof fullName !== "string" || typeof styleName !== "string") return null;
      if (typeof weight !== "number" || typeof width !== "number") return null;
      faces.push({ fullName, postscriptName, style: italic === 1 ? "italic" : "normal", styleName, verified: verified === 1, weight, width });
    }
    families.push({ faces, family: entry[0] });
  }
  return families;
}

function readCache(): InstalledFamily[] | null {
  try {
    const raw = localStorage.getItem(cacheKey);
    return raw ? unpackFamilies(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeCache(families: readonly InstalledFamily[] | null): void {
  try {
    if (families && families.length > 0) localStorage.setItem(cacheKey, JSON.stringify(packFamilies(families)));
    else localStorage.removeItem(cacheKey);
  } catch {
    // Storage full or blocked: the list is just read again next time.
  }
}

export function getInstalledFonts(): InstalledFontsState {
  return state;
}

// The read in progress, shared by every caller.
let reading: Promise<void> | null = null;

/**
 * Lists the installed fonts. Call it from a click the first time: Chrome only
 * shows its permission prompt in response to a user gesture.
 */
export async function loadInstalledFonts(): Promise<void> {
  const query = (window as LocalFontWindow).queryLocalFonts;
  if (typeof query !== "function") {
    setState({ ...state, status: "unsupported" });
    return;
  }
  if (reading) return reading;
  // A saved list stays on screen while the current one is read.
  if (state.status !== "ready") setState({ ...state, error: null, status: "loading" });
  reading = (async () => {
    try {
      const fonts = await query.call(window);
      if (fonts.length === 0) {
        // Chrome resolves with an empty list when the permission is denied.
        writeCache(null);
        setState({ error: null, families: [], status: "denied" });
        return;
      }
      fontData.clear();
      for (const font of fonts) if (font.postscriptName) fontData.set(font.postscriptName, font);
      inspections.clear();
      const families = groupInstalledFonts(fonts);
      // Keep the weights already read from the files of faces that are still the same.
      const known = new Map(state.families.flatMap((entry) => entry.faces.filter((face) => face.verified).map((face) => [face.postscriptName, face] as const)));
      const merged = families.map((entry) => {
        if (!entry.faces.some((face) => known.has(face.postscriptName))) return entry;
        return { ...entry, faces: entry.faces.map((face) => known.get(face.postscriptName) ?? face).sort(compareFaces) };
      });
      setState({ error: null, families: merged, status: "ready" });
      writeCache(merged);
      for (const family of inspected) void inspectInstalledFamily(family);
    } catch (error) {
      const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
      if (denied) writeCache(null);
      // A failed refresh keeps the saved list.
      if (state.status === "ready" && !denied) return;
      setState({
        error: error instanceof Error ? error.message : String(error),
        families: [],
        status: denied ? "denied" : "error",
      });
    } finally {
      reading = null;
    }
  })();
  return reading;
}

/**
 * Lists the fonts straight away when this site already has permission: the
 * saved list at once, then the current one.
 */
export async function loadInstalledFontsIfPermitted(): Promise<void> {
  if (state.status !== "idle") return;
  try {
    const permission = await navigator.permissions.query({ name: "local-fonts" as PermissionName });
    if (permission.state !== "granted") return;
    const saved = readCache();
    if (saved && state.status === "idle") setState({ error: null, families: saved, status: "ready" });
    await loadInstalledFonts();
  } catch {
    // Browsers without the "local-fonts" permission name wait for a click.
  }
}

// --- Reading a family's real properties -------------------------------------

/**
 * Reads weight, width and italic from the family's font files (OS/2 table), so
 * the Weight menu orders and labels faces the way the fonts define them. Runs
 * once per family, when it is picked. A collection file (.ttc) is read once
 * and answers for every face inside it.
 */
export function inspectInstalledFamily(family: string): Promise<void> {
  inspected.add(family);
  let pending = inspections.get(family);
  if (pending) return pending;
  // A saved list has no font files yet; this runs again once they're in.
  if (fontData.size === 0) return Promise.resolve();
  pending = (async () => {
    const entry = state.families.find((item) => item.family === family);
    if (!entry) return;
    const found = new Map<string, ReturnType<typeof readFaceProperties>>();
    for (const face of entry.faces) {
      if (found.has(face.postscriptName)) continue;
      const data = fontData.get(face.postscriptName);
      if (!data?.blob) continue;
      try {
        const bytes = await (await data.blob()).arrayBuffer();
        found.set(face.postscriptName, readFaceProperties(bytes, face.postscriptName));
        // Other faces of the same collection file come for free.
        for (const other of entry.faces) {
          if (found.has(other.postscriptName)) continue;
          const properties = readFaceProperties(bytes, other.postscriptName);
          if (properties?.postscriptName === other.postscriptName) found.set(other.postscriptName, properties);
        }
      } catch {
        // Keep the face as inferred from its name.
      }
    }
    if (found.size === 0) return;
    const faces = entry.faces
      .map((face): InstalledFace => {
        const properties = found.get(face.postscriptName);
        if (!properties) return face;
        return {
          ...face,
          style: properties.italic ? "italic" : "normal",
          verified: true,
          weight: properties.weight,
          width: properties.width,
        };
      })
      .sort(compareFaces);
    setState({
      ...state,
      families: state.families.map((item) => (item.family === family ? { ...item, faces } : item)),
    });
    writeCache(state.families);
  })();
  inspections.set(family, pending);
  return pending;
}

// --- Using a face -------------------------------------------------------------

/** Text boxes from before faces were tracked name the family only. */
export function installedCssFontName(family: string): string {
  return `Posta Local ${family}`;
}

/** Each installed face gets its own CSS family, so faces sharing a weight never collide. */
export function installedFaceCssName(postscriptName: string): string {
  return `Posta Face ${postscriptName}`;
}

const registered = new Map<string, Promise<boolean>>();

function closestFace(faces: readonly InstalledFace[], weight: number, style: "normal" | "italic"): InstalledFace | null {
  const sameStyle = faces.filter((face) => face.style === style);
  const pool = sameStyle.length > 0 ? sameStyle : faces;
  return pool.reduce<InstalledFace | null>(
    (best, face) => (!best || Math.abs(face.weight - weight) < Math.abs(best.weight - weight) ? face : best),
    null,
  );
}

export type InstalledFontRequest = Readonly<{
  family: string;
  // PostScript name of the exact face; null for older text boxes.
  face: string | null;
  style: "normal" | "italic";
  weight: number;
}>;

const quote = (name: string) => `local("${name.replace(/"/gu, '\\"')}")`;

/**
 * Registers one installed face for drawing. A named face is registered under
 * its own CSS family covering every weight, so the exact face draws with no
 * synthetic bolding. Older boxes without a face fall back to the family.
 */
export function ensureInstalledFace(request: InstalledFontRequest): Promise<boolean> {
  const key = request.face ? `face|${request.face}|${request.style}` : `${request.family}|${request.weight}|${request.style}`;
  let pending = registered.get(key);
  if (!pending) {
    let fontFace: FontFace;
    if (request.face) {
      fontFace = new FontFace(installedFaceCssName(request.face), quote(request.face), { style: request.style, weight: "1 1000" });
    } else {
      const entry = state.families.find((item) => item.family === request.family);
      const face = entry ? closestFace(entry.faces, request.weight, request.style) : null;
      const names = face ? [face.postscriptName, face.fullName] : [request.family];
      fontFace = new FontFace(installedCssFontName(request.family), names.map(quote).join(", "), {
        style: request.style,
        weight: String(request.weight),
      });
    }
    pending = fontFace.load().then(
      (loaded) => {
        document.fonts.add(loaded);
        return true;
      },
      () => false,
    );
    // A failure may be fixed by granting permission later; allow a retry then.
    pending.then((ok) => {
      if (!ok) registered.delete(key);
    });
    registered.set(key, pending);
  }
  return pending;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstalledFonts(): InstalledFontsState {
  return useSyncExternalStore(subscribe, getInstalledFonts, getInstalledFonts);
}
