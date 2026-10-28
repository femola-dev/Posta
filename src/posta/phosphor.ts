// Insert > Icons: Phosphor icons (https://phosphoricons.com, MIT), bundled
// from @phosphor-icons/core the way Phosphor's own site uses them. The
// catalog (names, tags, categories) is searched on the device, and each
// weight's SVGs are one chunk of the app (vite.config.ts), loaded the first
// time that weight is shown. Nothing is fetched from another site. An inserted icon saves its
// SVG in the slide.
//
// An icon is named "ph:<name>" in Regular and "ph:<name>-<weight>" in the
// other weights (the names earlier versions saved from Iconify).

import type { IconEntry } from "@phosphor-icons/core";

import { sizeSvg } from "./svg-markup";

export const iconStyles = ["regular", "thin", "light", "bold", "fill", "duotone"] as const;
export type IconStyle = (typeof iconStyles)[number];
export const phosphorPrefix = "ph";

/** "heart" in Bold → "ph:heart-bold". */
export function phosphorIcon(name: string, style: IconStyle): string {
  return `${phosphorPrefix}:${name}${style === "regular" ? "" : `-${style}`}`;
}

/** "ph:arrow-up-right-bold" → "arrow-up-right-bold" (the file name); null for anything else. */
function phosphorFile(full: string): string | null {
  const match = /^ph:([a-z0-9]+(?:-[a-z0-9]+)*)$/u.exec(full);
  return match ? match[1]! : null;
}

/** An icon's name for people: "ph:arrow-up-right-bold" → "Arrow up right". */
export function phosphorTitle(full: string): string {
  const file = phosphorFile(full) ?? full;
  const name = file.replace(/-(thin|light|bold|fill|duotone)$/u, "").replace(/-+/gu, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// --- Catalog and search --------------------------------------------------------

let catalog: Promise<readonly IconEntry[]> | null = null;

/** Every Phosphor icon's name, tags and categories (loaded once, on first use). */
export function loadPhosphorCatalog(): Promise<readonly IconEntry[]> {
  catalog ??= import("@phosphor-icons/core").then(
    (module) => module.icons,
    (error: unknown) => { catalog = null; throw error; },
  );
  return catalog;
}

/** How well one query word matches an icon; 0 when it doesn't. */
function wordScore(icon: IconEntry, word: string): number {
  const parts = [...icon.name.split("-"), ...(icon.alias?.name.split("-") ?? [])];
  if (parts.includes(word)) return 30;
  if (parts.some((part) => part.startsWith(word))) return 20;
  // Phosphor's own markers, not words.
  const tags = icon.tags.filter((tag) => !tag.startsWith("*"));
  if (tags.some((tag) => tag === word)) return 15;
  if (tags.some((tag) => tag.split(/\s+/u).some((part) => part.startsWith(word)))) return 10;
  if (icon.categories.some((category) => category.split(/\W+/u).some((part) => part.startsWith(word)))) return 5;
  return 0;
}

/**
 * Icon names matching `query`, best first, like phosphoricons.com: by name,
 * then by Phosphor's tags ("money" finds currency-dollar) and categories.
 * Every word of the query must match.
 */
export function searchPhosphor(icons: readonly IconEntry[], query: string): string[] {
  const words = query.toLowerCase().split(/[\s,_-]+/u).filter(Boolean);
  if (words.length === 0) return [];
  const phrase = words.join("-");
  const scored: { name: string; score: number }[] = [];
  for (const icon of icons) {
    let score = 0;
    for (const word of words) {
      const points = wordScore(icon, word);
      if (points === 0) { score = 0; break; }
      score += points;
    }
    if (score === 0) continue;
    if (icon.name === phrase || icon.alias?.name === phrase) score += 100;
    else if (icon.name.startsWith(phrase)) score += 50;
    scored.push({ name: icon.name, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .map((item) => item.name);
}

// --- SVGs ------------------------------------------------------------------------

// Each weight is one module made by vite.config.ts (postaPhosphorWeightsPlugin).
const weightModules: Record<IconStyle, () => Promise<{ default: Readonly<Record<string, string>> }>> = {
  bold: () => import("virtual:phosphor-weight/bold"),
  duotone: () => import("virtual:phosphor-weight/duotone"),
  fill: () => import("virtual:phosphor-weight/fill"),
  light: () => import("virtual:phosphor-weight/light"),
  regular: () => import("virtual:phosphor-weight/regular"),
  thin: () => import("virtual:phosphor-weight/thin"),
};

const weights = new Map<IconStyle, Promise<Readonly<Record<string, string>>>>();

/** One weight's SVGs by file name ("heart-fill"), loaded once. */
function loadWeight(style: IconStyle): Promise<Readonly<Record<string, string>>> {
  let promise = weights.get(style);
  if (!promise) {
    promise = weightModules[style]().then(
      (module) => module.default,
      (error: unknown) => { weights.delete(style); throw error; },
    );
    weights.set(style, promise);
  }
  return promise;
}

/** The weight a file name is drawn in: "heart-fill" → fill, "heart" → regular. */
function fileStyle(file: string): IconStyle {
  const suffix = /-(thin|light|bold|fill|duotone)$/u.exec(file)?.[1];
  return (suffix as IconStyle | undefined) ?? "regular";
}

/** The icon's SVG markup ("ph:heart-fill"), sized for crisp drawing at any slide size. */
export async function phosphorSvg(full: string): Promise<string> {
  const file = phosphorFile(full);
  if (!file) throw new Error(`"${full}" is not a Phosphor icon.`);
  const svgs = await loadWeight(fileStyle(file));
  const svg = Object.hasOwn(svgs, file) ? svgs[file] : undefined;
  if (!svg) throw new Error(`Phosphor has no icon "${full}".`);
  return sizeSvg(svg);
}
