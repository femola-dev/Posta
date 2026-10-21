// Loads every uploaded font file (target `type.fonts`) as a FontFace and keeps
// a catalog of families and weights for the Typography panel. Each family is
// registered under a "Posta <family>" CSS name, so an uploaded font always wins
// over a system font with the same name.

import { bundledFamilies } from "./bundled-fonts";
import { notifyFontsChanged } from "./font-events";
import { readFontInfo, type FontInfo } from "./font-files";
import { ensureInstalledFace, installedCssFontName, installedFaceCssName } from "./installed-fonts";
import type { FontSource, FontStyle } from "./layout";
import { getPresentationUrl } from "./media-resources";
import type { PostaMediaAsset } from "./slide-model";

export const fontsTarget = "type.fonts";

type LoadedFont = Readonly<{
  assetId: string;
  error: string | null;
  fileName: string;
  info: FontInfo | null;
  status: "loading" | "ready" | "error";
}>;

export type FontFamilyEntry = Readonly<{
  // Ships with Posta (bundled-fonts.ts) rather than uploaded.
  bundled?: boolean;
  faces: readonly Readonly<{ style: "normal" | "italic"; weight: number }>[];
  family: string;
  variable: boolean;
}>;

/** Whether a family ships with Posta (it may still be loading). */
export const isBundledFamily = (family: string): boolean => bundledFamilies.some((entry) => entry.family === family);

export type FontCatalog = Readonly<{
  families: readonly FontFamilyEntry[];
  files: readonly LoadedFont[];
}>;

const loaded = new Map<string, LoadedFont>();
const loads = new Map<string, Promise<LoadedFont>>();
const faces = new Map<string, FontFace>();
const listeners = new Set<() => void>();
let catalog: FontCatalog = { families: [], files: [] };

export function cssFontName(family: string): string {
  return `Posta ${family}`;
}

export const systemFontStack = "system-ui, -apple-system, sans-serif";

export function cssFontFamily(family: string | null, source: FontSource = "uploaded", face: string | null = null): string {
  if (!family) return systemFontStack;
  const name =
    source === "installed" ? (face ? installedFaceCssName(face) : installedCssFontName(family)) : cssFontName(family);
  return `"${name.replace(/"/gu, '\\"')}", ${systemFontStack}`;
}

function rebuildCatalog(): void {
  const byFamily = new Map<string, { faces: Map<string, { style: "normal" | "italic"; weight: number }>; variable: boolean }>();
  for (const font of loaded.values()) {
    if (font.status !== "ready" || !font.info) continue;
    const entry = byFamily.get(font.info.family) ?? { faces: new Map(), variable: false };
    if (font.info.variable) {
      entry.variable = true;
      for (let weight = 100; weight <= 900; weight += 100) {
        entry.faces.set(`${weight}-${font.info.style}`, { style: font.info.style, weight });
      }
    } else {
      entry.faces.set(`${font.info.weight}-${font.info.style}`, { style: font.info.style, weight: font.info.weight });
    }
    byFamily.set(font.info.family, entry);
  }
  // Built-in fonts, unless a file of the same family was uploaded.
  const builtIn: FontFamilyEntry[] = bundledFamilies
    .filter((entry) => bundledReady.has(entry.family) && !byFamily.has(entry.family))
    .map((entry) => ({
      bundled: true,
      faces: [...new Set(entry.faces.map((face) => face.style))].flatMap((style) => entry.weights.map((weight) => ({ style, weight }))),
      family: entry.family,
      variable: entry.variable,
    }));
  catalog = {
    families: [
      ...[...byFamily.entries()]
        .map(([family, entry]) => ({
          faces: [...entry.faces.values()].sort((a, b) => a.weight - b.weight || a.style.localeCompare(b.style)),
          family,
          variable: entry.variable,
        })),
      ...builtIn,
    ].sort((a, b) => a.family.localeCompare(b.family)),
    files: [...loaded.values()],
  };
  for (const listener of listeners) listener();
}

// Built-in fonts load once, from Posta's own files.
const bundledReady = new Set<string>();
let bundledLoad: Promise<void> | null = null;

function loadBundledFonts(): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
  bundledLoad ??= Promise.all(bundledFamilies.map(async (entry) => {
    try {
      const fontFaces = entry.faces.map((face) => new FontFace(cssFontName(entry.family), `url("${face.url}")`, {
        style: face.style,
        unicodeRange: face.unicodeRange,
        weight: face.weight,
      }));
      await Promise.all(fontFaces.map((face) => face.load()));
      for (const face of fontFaces) document.fonts.add(face);
      bundledReady.add(entry.family);
    } catch {
      // Offline before the files were cached: the family isn't offered.
    }
  })).then(() => rebuildCatalog());
  return bundledLoad;
}

async function loadFont(asset: PostaMediaAsset, url: string): Promise<LoadedFont> {
  try {
    const bytes = await (await fetch(url)).arrayBuffer();
    const info = readFontInfo(bytes, asset.fileName);
    const face = new FontFace(cssFontName(info.family), bytes, {
      style: info.style,
      weight: info.variable ? "100 900" : String(info.weight),
    });
    await face.load();
    document.fonts.add(face);
    notifyFontsChanged();
    faces.set(asset.id, face);
    return { assetId: asset.id, error: null, fileName: asset.fileName, info, status: "ready" };
  } catch (error) {
    return {
      assetId: asset.id,
      error: error instanceof Error ? error.message : String(error),
      fileName: asset.fileName,
      info: null,
      status: "error",
    };
  }
}

// 0.0.0.0 kept one heading and one body font in their own upload slots; those
// uploads still count as brand fonts.
const legacyFontTargets = new Set([fontsTarget, "type.headingFont", "type.bodyFont"]);

export function fontAssets(mediaAssets: readonly PostaMediaAsset[]): PostaMediaAsset[] {
  return mediaAssets.filter(
    (asset) => asset.sourceTarget !== undefined && legacyFontTargets.has(asset.sourceTarget) && asset.lifecycle !== "unavailable",
  );
}

/** Loads new font uploads and forgets removed ones. Safe to call on every render. */
export function syncUploadedFonts(mediaAssets: readonly PostaMediaAsset[]): Promise<void> {
  const assets = fontAssets(mediaAssets);
  const ids = new Set(assets.map((asset) => asset.id));
  let changed = false;
  for (const id of [...loaded.keys()]) {
    if (ids.has(id)) continue;
    const face = faces.get(id);
    if (face) document.fonts.delete(face);
    faces.delete(id);
    loaded.delete(id);
    loads.delete(id);
    changed = true;
  }
  const pending: Promise<unknown>[] = [loadBundledFonts()];
  for (const asset of assets) {
    const url = getPresentationUrl(asset.id);
    if (!url) continue;
    let load = loads.get(asset.id);
    if (!load) {
      loaded.set(asset.id, { assetId: asset.id, error: null, fileName: asset.fileName, info: null, status: "loading" });
      changed = true;
      load = loadFont(asset, url).then((font) => {
        if (loads.get(asset.id) === load) {
          loaded.set(asset.id, font);
          rebuildCatalog();
        }
        return font;
      });
      loads.set(asset.id, load);
    }
    pending.push(load);
  }
  if (changed) rebuildCatalog();
  return Promise.all(pending).then(() => undefined);
}

export type UsedFont = Readonly<{ face: string | null; family: string; source: FontSource; style: FontStyle; weight: number }>;

/**
 * Export waits for every font its text boxes use. A font that is missing or
 * failed to load blocks the export instead of drawing a fallback font.
 */
export async function ensureFontsReady(
  mediaAssets: readonly PostaMediaAsset[],
  usedFonts: readonly UsedFont[],
): Promise<void> {
  if (usedFonts.some((font) => font.source === "uploaded")) {
    for (const asset of fontAssets(mediaAssets)) {
      if (!getPresentationUrl(asset.id)) {
        throw new Error(`Font "${asset.fileName}" is still loading. Try the export again in a moment.`);
      }
    }
    await syncUploadedFonts(mediaAssets);
  }
  for (const font of usedFonts) {
    if (font.source === "installed") {
      if (!(await ensureInstalledFace({ face: font.face, family: font.family, style: font.style, weight: font.weight }))) {
        throw new Error(
          `Installed font "${font.family}" could not be found on this computer. Export is blocked rather than using a fallback font.`,
        );
      }
      continue;
    }
    if (!catalog.families.some((entry) => entry.family === font.family)) {
      const failed = catalog.files.find((file) => file.status === "error");
      throw new Error(
        `Font "${font.family}" is not loaded${failed ? ` ("${failed.fileName}" failed: ${failed.error})` : ""}. Export is blocked rather than using a fallback font.`,
      );
    }
  }
}

export function getFontCatalog(): FontCatalog {
  return catalog;
}

/** React reads the catalog with useFontCatalog (src/app/editor-hooks.ts). */
export function subscribeFontCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
