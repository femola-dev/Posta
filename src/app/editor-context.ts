import type { ToolcraftState } from "@/toolcraft/runtime/state/types";

import { readSelectionOnSlide, readSlideLayout, type Selection, type SlideLayout } from "../posta/layout";
import { postaTargets, readDeck, resolveSlides, type Deck, type MediaAsset, type Slide } from "../posta/slide-model";

export type EditorContext = Readonly<{
  deck: Deck;
  layout: SlideLayout;
  layoutValue: unknown;
  selection: Selection;
  // The selected slide; the first slide when nothing is selected.
  slide: Slide | null;
  slides: readonly Slide[];
}>;

/** What the panel controls edit: the selected slide, its layout and selection. */
export function readEditorContext(state: ToolcraftState): EditorContext {
  const assets = state.mediaAssets as readonly MediaAsset[];
  const deck = readDeck(state.values, assets);
  const slides = resolveSlides(deck, assets);
  const selectionValue = state.values[postaTargets.selection];
  const selectedId =
    typeof selectionValue === "object" && selectionValue !== null ? (selectionValue as { slideId?: unknown }).slideId : null;
  const slide = slides.find((item) => item.id === selectedId) ?? slides[0] ?? null;
  const layoutValue = state.values[postaTargets.layout];
  const layout = readSlideLayout(layoutValue, slide?.id ?? "");
  return {
    deck,
    layout,
    layoutValue,
    selection: readSelectionOnSlide(selectionValue, slide?.id ?? null, layout),
    slide,
    slides,
  };
}
