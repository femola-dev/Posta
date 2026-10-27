// Deleting slides: the Delete key on selected slides and each slide's ⋯ menu
// both come here. Empty slides go at once; when any of them holds something
// (text, media, shapes, logos or its own background) a dialog asks first.
// Lowering the slide count has its own inline warning (SlidesControl.tsx).

import { useEffect, useRef, useSyncExternalStore, type Dispatch } from "react";
import { createPortal } from "react-dom";

import type { ToolcraftCommand, ToolcraftState } from "@/toolcraft/runtime/state/types";
import { usePortalLayerContainer } from "@/toolcraft/ui";

import { deleteSlides, slideHasContent } from "../posta/deck-ops";
import { postaTargets, readDeck, type MediaAsset } from "../posta/slide-model";
import { applyDeckEdit } from "./slide-commands";
import styles from "./SlideDeleteDialog.module.css";

type Pending = Readonly<{
  dispatch: Dispatch<ToolcraftCommand>;
  // Slide numbers (1-based) of every slide being deleted, and of those with content.
  numbers: readonly number[];
  slideIds: readonly string[];
  withContent: readonly number[];
}>;

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const setPending = (next: Pending | null) => {
  pending = next;
  for (const listener of listeners) listener();
};

function remove(dispatch: Dispatch<ToolcraftCommand>, state: ToolcraftState, slideIds: readonly string[]): void {
  const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
  const edit = deleteSlides(deck, state.values[postaTargets.layout], slideIds);
  if (edit) applyDeckEdit(dispatch, edit, slideIds.length > 1 ? "Delete slides" : "Delete slide");
}

/** Deletes the slides, or asks first when any of them has content. */
export function requestSlideDelete(dispatch: Dispatch<ToolcraftCommand>, state: ToolcraftState, slideIds: readonly string[]): void {
  const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
  const layout = state.values[postaTargets.layout];
  const ids = deck.slides.filter((slide) => slideIds.includes(slide.id)).map((slide) => slide.id);
  if (ids.length === 0) return;
  const numberOf = (id: string) => deck.slides.findIndex((slide) => slide.id === id) + 1;
  const withContent = ids.filter((id) => slideHasContent(deck, layout, id)).map(numberOf);
  if (withContent.length === 0) {
    remove(dispatch, state, ids);
    return;
  }
  setPending({ dispatch, numbers: ids.map(numberOf), slideIds: ids, withContent });
}

// The redesign's "CTRL + Z", as the keys read on this computer.
const undoShortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/u.test(navigator.platform || navigator.userAgent) ? "⌘Z" : "Ctrl+Z";

const list = (numbers: readonly number[]) =>
  numbers.length < 3 ? numbers.join(" and ") : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;

/** Always mounted (EditorHosts.tsx). */
export function SlideDeleteDialogHost({ getState }: Readonly<{ getState: () => ToolcraftState }>) {
  const current = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => pending,
    () => null,
  );
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Inside the theme scope's portal root, so the dialog gets the theme's tokens.
  const layer = usePortalLayerContainer();
  useEffect(() => {
    if (!current) return;
    cancelRef.current?.focus();
    // Safari doesn't focus clicked buttons, so Escape is caught on the window.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setPending(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [current]);
  if (!current) return null;

  const several = current.numbers.length > 1;
  const title = several ? `Delete ${current.numbers.length} slides?` : `Delete slide ${current.numbers[0]}?`;
  const detail = current.withContent.length > 1
    ? `Slides ${list(current.withContent)} contain text, images, or shapes.`
    : `Slide ${current.withContent[0]} contains text, images, or shapes.`;
  const confirm = () => {
    setPending(null);
    remove(current.dispatch, getState(), current.slideIds);
  };

  return createPortal(
    <div className={styles.backdrop} data-posta-slide-delete="" onPointerDown={(event) => { if (event.target === event.currentTarget) setPending(null); }}>
      <div aria-describedby="posta-slide-delete-text" aria-labelledby="posta-slide-delete-title" aria-modal="true" className={styles.dialog} role="alertdialog">
        <p className={styles.title} id="posta-slide-delete-title">{title}</p>
        <div className={styles.body} id="posta-slide-delete-text">
          <p className={styles.text}>{detail}</p>
          <p className={styles.text}>To undo changes, just hit the Undo button below or {undoShortcut}.</p>
        </div>
        <div className={styles.actions}>
          <button className={styles.cancel} onClick={() => setPending(null)} ref={cancelRef} type="button">Cancel</button>
          <button className={styles.confirm} onClick={confirm} type="button">Confirm Delete</button>
        </div>
      </div>
    </div>,
    (layer && "current" in layer ? layer.current : layer) ?? document.body,
  );
}
