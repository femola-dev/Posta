// Slide operations: duplicate, insert, move and delete slides. Each returns
// the new deck and slide layouts together, so the caller writes both in one
// undo step (slide-commands.ts). Pure functions.

import { orderedElements, opacityKey } from "./elements";
import { readSlideLayout, withSlideLayout, type ElementRef, type LayoutValue, type SlideLayout } from "./layout";
import { createDeckSlide, maxSlides, newSlideId, type Deck } from "./slide-model";

export type DeckEdit = Readonly<{ deck: Deck; layout: unknown; selectId: string | null }>;

let copyCounter = 0;
const copyId = (element: ElementRef["element"]) => `${element}-${Date.now().toString(36)}-c${(copyCounter += 1).toString(36)}`;

/** A copy of a slide's layout with new element ids (order, opacity, hide and lock follow). */
export function cloneSlideLayout(layout: SlideLayout): SlideLayout {
  const ids = new Map<string, string>();
  const renamed = <T extends { id: string }>(element: ElementRef["element"], items: readonly T[] | undefined) =>
    items?.map((item) => {
      const id = copyId(element);
      ids.set(opacityKey({ element, id: item.id }), id);
      return { ...item, id };
    });
  const texts = renamed("text", layout.texts) ?? [];
  const vectors = renamed("vector", layout.vectors);
  const mediaFrames = renamed("media", layout.mediaFrames);
  const logos = renamed("logo", layout.logos);
  const rekey = (key: string) => {
    const id = ids.get(key);
    return id ? `${key.slice(0, key.indexOf(":"))}:${id}` : null;
  };
  const keys = (list: readonly string[] | undefined) => list?.flatMap((key) => rekey(key) ?? []);
  return {
    ...layout,
    texts,
    ...(vectors ? { vectors } : {}),
    ...(mediaFrames ? { mediaFrames } : {}),
    ...(logos ? { logos } : {}),
    order: orderedElements(layout).map((ref) => ({ element: ref.element, id: ids.get(opacityKey(ref)) ?? ref.id })),
    ...(layout.opacity ? { opacity: Object.fromEntries(Object.entries(layout.opacity).flatMap(([key, value]) => (rekey(key) ? [[rekey(key)!, value]] : []))) } : {}),
    ...(layout.hidden ? { hidden: keys(layout.hidden) } : {}),
    ...(layout.locked ? { locked: keys(layout.locked) } : {}),
  };
}

const indexOf = (deck: Deck, slideId: string) => deck.slides.findIndex((slide) => slide.id === slideId);

/** A copy right after the slide: same settings and media, its own elements. */
export function duplicateSlide(deck: Deck, layoutValue: unknown, slideId: string): DeckEdit | null {
  const at = indexOf(deck, slideId);
  if (at < 0 || deck.slides.length >= maxSlides) return null;
  const id = newSlideId();
  const copy = { ...deck.slides[at]!, id, logo: false };
  const slides = [...deck.slides.slice(0, at + 1), copy, ...deck.slides.slice(at + 1)];
  return {
    deck: { ...deck, slides },
    layout: withSlideLayout(layoutValue, id, cloneSlideLayout(readSlideLayout(layoutValue, slideId))),
    selectId: id,
  };
}

/** A blank slide before or after `slideId`. */
export function insertSlide(deck: Deck, layoutValue: unknown, slideId: string, where: "before" | "after"): DeckEdit | null {
  const at = indexOf(deck, slideId);
  if (at < 0 || deck.slides.length >= maxSlides) return null;
  const slide = createDeckSlide();
  const index = where === "before" ? at : at + 1;
  return { deck: { ...deck, slides: [...deck.slides.slice(0, index), slide, ...deck.slides.slice(index)] }, layout: layoutValue, selectId: slide.id };
}

/** Moves a slide to `to` (an index in the deck after the move). */
export function moveSlide(deck: Deck, layoutValue: unknown, slideId: string, to: number): DeckEdit | null {
  const at = indexOf(deck, slideId);
  const target = Math.max(0, Math.min(deck.slides.length - 1, to));
  if (at < 0 || target === at) return null;
  const slides = deck.slides.filter((slide) => slide.id !== slideId);
  slides.splice(target, 0, deck.slides[at]!);
  return { deck: { ...deck, slides }, layout: layoutValue, selectId: slideId };
}

/** Removes slides (a deck always keeps one) and their layouts. */
export function deleteSlides(deck: Deck, layoutValue: unknown, slideIds: readonly string[]): DeckEdit | null {
  if (!slideIds.some((id) => indexOf(deck, id) >= 0)) return null;
  const first = Math.min(...slideIds.map((id) => indexOf(deck, id)).filter((index) => index >= 0));
  const remaining = deck.slides.filter((slide) => !slideIds.includes(slide.id));
  const slides = remaining.length ? remaining : [createDeckSlide()];
  const layout = Object.fromEntries(Object.entries((layoutValue ?? {}) as LayoutValue).filter(([id]) => !slideIds.includes(id)));
  return { deck: { ...deck, slides }, layout, selectId: slides[Math.min(first, slides.length - 1)]!.id };
}

/** Whether a slide holds anything a user made: media, text, shapes or logos. */
export function slideHasContent(deck: Deck, layoutValue: unknown, slideId: string): boolean {
  const slide = deck.slides.find((item) => item.id === slideId);
  if (!slide) return false;
  const layout = readSlideLayout(layoutValue, slideId);
  return slide.media !== null || slide.background !== null || layout.texts.some((box) => box.text.trim() !== "")
    || !!layout.vectors?.length || !!layout.mediaFrames?.length || !!layout.logos?.length;
}
