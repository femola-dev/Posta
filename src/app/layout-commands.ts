import type * as React from "react";

import type { ToolcraftCommand } from "@/toolcraft/runtime/state/types";

import { layoutTarget, selectionTarget, withSlideLayout, type Selection, type SlideLayout } from "../posta/layout";
import { postaTargets, type Deck } from "../posta/slide-model";

const deckTarget = postaTargets.deck;

type Dispatch = React.Dispatch<ToolcraftCommand>;

export type LayoutWrite = Readonly<{
  // Consecutive writes with the same group (one drag, one typing session) undo as one step.
  historyGroup?: string;
  label: string;
}>;

export function writeSlideLayout(
  dispatch: Dispatch,
  layoutValue: unknown,
  slideId: string,
  next: SlideLayout,
  { historyGroup, label }: LayoutWrite,
): void {
  dispatch({
    history: historyGroup ? "merge" : "record",
    ...(historyGroup ? { historyGroup } : {}),
    label,
    target: layoutTarget,
    type: "controls.setValue",
    value: withSlideLayout(layoutValue, slideId, next),
  });
}

/** Selection is editor state: saved with the workspace but never an undo step. */
export function writeSelection(dispatch: Dispatch, selection: Selection): void {
  dispatch({ history: "skip", target: selectionTarget, type: "controls.setValue", value: selection });
}

export function writeDeck(dispatch: Dispatch, deck: Deck, { historyGroup, label }: LayoutWrite): void {
  dispatch({
    history: historyGroup ? "merge" : "record",
    ...(historyGroup ? { historyGroup } : {}),
    label,
    target: deckTarget,
    type: "controls.setValue",
    value: deck,
  });
}

/** Maps a kit control's change meta (live drag vs commit) onto one undo step per gesture. */
export function gestureGroup(meta: { history?: string; historyGroup?: string } | undefined, fallback: string): string | undefined {
  if (meta?.historyGroup) return meta.historyGroup;
  return meta?.history === "merge" ? fallback : undefined;
}
