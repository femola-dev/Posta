// Fonts installed on this computer, read through Chrome's Local Font Access
// API (window.queryLocalFonts). Listing reads only names; a face is registered
// with the browser (as a `local()` FontFace) the first time a text box uses it,
// so a Mac with 1,500 fonts costs nothing until one is picked.
//
// Chrome asks for permission once per site. Frozen builds open on 127.0.0.1,
// a different site, so they ask separately.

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

function setState(next: InstalledFontsState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function getInstalledFonts(): InstalledFontsState {
  return state;
}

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
  if (state.status === "loading") return;
  setState({ ...state, error: null, status: "loading" });
  try {
    const fonts = await query.call(window);
    if (fonts.length === 0) {
      // Chrome resolves with an empty list when the permission is denied.
      setState({ error: null, families: [], status: "denied" });
      return;
    }
    fontData.clear();
    for (const font of fonts) if (font.postscriptName) fontData.set(font.postscriptName, font);
    inspections.clear();
    setState({ error: null, families: groupInstalledFonts(fonts), status: "ready" });
  } catch (error) {
    const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
    setState({
      error: error instanceof Error ? error.message : String(error),
      families: [],
      status: denied ? "denied" : "error",
    });
  }
}

/** Lists the fonts straight away when this site already has permission. */
export async function loadInstalledFontsIfPermitted(): Promise<void> {
  if (state.status !== "idle") return;
  try {
    const permission = await navigator.permissions.query({ name: "local-fonts" as PermissionName });
    if (permission.state === "granted") await loadInstalledFonts();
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
  let pending = inspections.get(family);
  if (pending) return pending;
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
