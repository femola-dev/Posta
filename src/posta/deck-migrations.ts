// Upgrades work saved by older versions of Posta. Pure functions: the editor
// runs them once when a workspace opens (DataMigrationHost and
// LogoMigrationHost in src/app), and the golden-fixture tests run them on
// workspaces saved by the frozen 0.1.0.0, 0.2.0.0 and 0.3.0.0 builds (__fixtures__/).
//
// The deck records the format it was saved in (Deck.postaDataVersion):
//
//   0  Saved before versions were recorded (Posta 0.0.0.0 to 0.3.8.0). Three shapes:
//      - 0.0.0.0 and 0.1.0.0: no deck. Each uploaded slide file (target slides.media)
//        was a slide; they become Carousel slides with the same ids, so text
//        boxes keyed by those ids carry over (readDeck does the reading).
//      - 0.1.1.0 to 1.2.x: slides showed the one logo file (DeckSlide.logo,
//        missing means on). They become placed logos (upgradeSlideLogos),
//        once the logo's size is known.
//      - No deck at all: the slides were never edited and no format was ever
//        chosen, so the workspace starts as a Reel like any new one (0.3.7.0),
//        and the canvas follows even if an older default left it Carousel
//        sized. A saved deck keeps its format: a saved Carousel may have
//        been chosen, so it is never switched.
//   1  Posta 0.3.9.0 to 0.4.4.0: a text box had one effect (`effect`, with an
//      optional `effectColor`). It becomes `effects`, which can hold a shadow,
//      an outline and a highlight together; an outline gets the width it
//      was drawn with (8% of the font size), so nothing looks different.
//   2  The current format.

import { newLogoId, readSlideLayout, readTextEffects, withSlideLayout, type LayoutValue } from "./layout";
import type { MediaFrame } from "./media-frame";
import { finiteNumber, record } from "./read-values";
import {
  postaDataVersion,
  postaTargets,
  readDeck,
  readDeckSlide,
  slideFormats,
  type Deck,
  type MediaAsset,
} from "./slide-model";

export { postaDataVersion };

export type CanvasSize = Readonly<{ height: number; width: number }>;

type SavedValues = Readonly<Record<string, unknown>>;

/** The saved-work version of `values` (0 when none was recorded). */
export function readPostaDataVersion(values: SavedValues): number {
  return Math.max(0, Math.floor(finiteNumber(record(values[postaTargets.deck]).postaDataVersion, 0)));
}

export type WorkspaceUpgrade = Readonly<{
  /** The canvas size to apply, or null to keep it. */
  canvasSize: CanvasSize | null;
  deck: Deck;
  /** The slide layouts to save, or null to keep them. */
  layoutValue: unknown;
}>;

/**
 * The deck to save so `values` is in the current format, or null when it
 * already is (or was saved by a newer Posta, which this build leaves alone).
 */
export function upgradeWorkspace(
  values: SavedValues,
  mediaAssets: readonly MediaAsset[],
  canvasSize: CanvasSize,
): WorkspaceUpgrade | null {
  if (readPostaDataVersion(values) >= postaDataVersion) return null;
  const saved = record(values[postaTargets.deck]);
  const hasSavedDeck = Array.isArray(saved.slides) && saved.slides.some((slide) => readDeckSlide(slide) !== null);
  const deck = readDeck(values, mediaAssets);
  const size = slideFormats[deck.format];
  const canvasMatches = canvasSize.width === size.width && canvasSize.height === size.height;
  return {
    canvasSize: hasSavedDeck || canvasMatches ? null : { height: size.height, width: size.width },
    deck: { ...deck, postaDataVersion },
    layoutValue: upgradeTextEffects(values[postaTargets.layout]),
  };
}

/**
 * Text boxes saved with one `effect` (data version 1 and earlier) get
 * `effects` instead. Null when no box has one.
 */
export function upgradeTextEffects(layoutValue: unknown): unknown {
  let changed = false;
  const layouts = Object.fromEntries(Object.entries(record(layoutValue)).map(([slideId, raw]) => {
    const slide = record(raw);
    if (!Array.isArray(slide.texts)) return [slideId, raw];
    const texts = slide.texts.map((text: unknown) => {
      const box = record(text);
      if (!("effect" in box) && !("effectColor" in box)) return text;
      changed = true;
      const { effect: _effect, effectColor: _color, ...rest } = box;
      return { ...rest, ...readTextEffects(box) };
    });
    return [slideId, { ...slide, texts }];
  }));
  return changed ? layouts : null;
}

export type SlideLogoUpgrade = Readonly<{ deck: Deck; layoutValue: unknown }>;

/**
 * Turns pre-1.3 slides that showed the one logo file into placed logos at
 * the frame each slide used (`layout.logoFrame`) or `logo.frame`, the
 * default placement. Without a logo file nothing was shown, so the slides are
 * only switched off. Null when no slide needs it.
 */
export function upgradeSlideLogos(
  values: SavedValues,
  mediaAssets: readonly MediaAsset[],
  logo: Readonly<{ assetId: string; frame: MediaFrame }> | null,
): SlideLogoUpgrade | null {
  const deck = readDeck(values, mediaAssets);
  const legacy = deck.slides.filter((slide) => slide.logo);
  if (legacy.length === 0) return null;
  let layoutValue: unknown = values[postaTargets.layout];
  if (logo) {
    for (const slide of legacy) {
      const { logoFrame, logoTint, ...rest } = readSlideLayout(layoutValue, slide.id);
      const frame = logoFrame ?? logo.frame;
      layoutValue = withSlideLayout(layoutValue, slide.id, {
        ...rest,
        logos: [
          ...(rest.logos ?? []),
          { assetId: logo.assetId, height: frame.height, id: newLogoId(), width: frame.width, x: frame.x, y: frame.y, ...(logoTint ? { tint: logoTint } : {}) },
        ],
      });
    }
  }
  return {
    deck: { ...deck, slides: deck.slides.map((slide) => (slide.logo ? { ...slide, logo: false } : slide)) },
    layoutValue: layoutValue as LayoutValue | undefined,
  };
}
