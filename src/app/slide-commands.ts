// Slide commands for the slide menu, the slide labels and the Slides panel:
// duplicate, insert, move, delete. Each writes the deck and the slide layouts
// together, so one undo puts everything back (deck-ops.ts does the work).

import type * as React from "react";

import type { ToolcraftCommand, ToolcraftState } from "@/toolcraft/runtime/state/types";

import { deleteSlides, duplicateSlide, insertSlide, moveSlide, type DeckEdit } from "../posta/deck-ops";
import { postaTargets, readDeck, type MediaAsset } from "../posta/slide-model";
import { setEditingTextId } from "../posta/editor-ui";
import { fitWholeDeckNext } from "./canvas-fit";
import { writeSelection } from "./layout-commands";

type Dispatch = React.Dispatch<ToolcraftCommand>;

export type SlideAction = "duplicate" | "insert-before" | "insert-after" | "move-left" | "move-right" | "delete";

export const slideActionLabels: Readonly<Record<SlideAction, string>> = {
  delete: "Delete slide",
  duplicate: "Duplicate slide",
  "insert-after": "Insert slide after",
  "insert-before": "Insert slide before",
  "move-left": "Move slide left",
  "move-right": "Move slide right",
};

/** Writes a deck edit as one undo step and selects the slide it names. */
export function applyDeckEdit(dispatch: Dispatch, edit: DeckEdit, label: string, refit = true): void {
  dispatch({
    label,
    type: "controls.apply",
    values: { [postaTargets.deck]: edit.deck, [postaTargets.layout]: edit.layout },
  });
  setEditingTextId(null);
  writeSelection(dispatch, edit.selectId ? { element: "slide", slideId: edit.selectId } : null);
  if (refit) {
    fitWholeDeckNext();
    dispatch({ type: "canvas.center" });
  }
}

export function runSlideAction(dispatch: Dispatch, state: ToolcraftState, slideId: string, action: SlideAction): void {
  const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
  const layout = state.values[postaTargets.layout];
  const index = deck.slides.findIndex((slide) => slide.id === slideId);
  const edit =
    action === "duplicate" ? duplicateSlide(deck, layout, slideId)
      : action === "insert-before" ? insertSlide(deck, layout, slideId, "before")
        : action === "insert-after" ? insertSlide(deck, layout, slideId, "after")
          : action === "move-left" ? moveSlide(deck, layout, slideId, index - 1)
            : action === "move-right" ? moveSlide(deck, layout, slideId, index + 1)
              : deleteSlides(deck, layout, [slideId]);
  // Moving keeps the zoom: the row is the same width.
  if (edit) applyDeckEdit(dispatch, edit, slideActionLabels[action], action !== "move-left" && action !== "move-right");
}

/** Drag a slide label onto another spot. */
export function moveSlideTo(dispatch: Dispatch, state: ToolcraftState, slideId: string, to: number): void {
  const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
  const edit = moveSlide(deck, state.values[postaTargets.layout], slideId, to);
  if (edit) applyDeckEdit(dispatch, edit, "Move slide", false);
}
