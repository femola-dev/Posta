// Editor behavior that must not depend on a panel section being expanded
// (collapsed sections unmount): the media file input and library popup, the
// logo and font file inputs, converting pre-v4 slide logos, the one-time
// switch to Reel, and opening Selection for whatever was just added or
// picked. Mounted in the top-left chrome slot.

import { useEffect } from "react";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

import { selectionTarget } from "../posta/layout";
import { postaTargets, readDeck, slideFormats, type MediaAsset } from "../posta/slide-model";
import { BrandUploadsHost } from "./BrandKit";
import { LogoMigrationHost } from "./LogoControl";
import { fitWholeDeckNext } from "./canvas-fit";
import { MediaLibraryHost } from "./MediaLibrary";
import { selectionSection } from "./posta-controls";
import { hasRecentSelectionIntent, markSelectionIntent } from "./selection-intent";

function selectionKey(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const { element, id, slideId } = value as { element?: unknown; id?: unknown; slideId?: unknown };
  if (typeof element !== "string" || element === "slide") return null;
  return `${String(slideId)}:${element}:${typeof id === "string" ? id : ""}`;
}

/**
 * When the user selects something new (an Insert, a canvas click, a key),
 * expands the Selection section if it was collapsed and scrolls the panel so
 * it starts at the top when its controls are cut off. A selection restored
 * with the workspace, with no click or key press just before it, is left alone.
 */
function SelectionRevealHost() {
  const dispatch = useToolcraftDispatch();
  const key = useToolcraftSelector((state) => selectionKey(state.values[selectionTarget]));
  useEffect(() => {
    window.addEventListener("pointerdown", markSelectionIntent, true);
    window.addEventListener("keydown", markSelectionIntent, true);
    return () => {
      window.removeEventListener("pointerdown", markSelectionIntent, true);
      window.removeEventListener("keydown", markSelectionIntent, true);
    };
  }, []);
  useEffect(() => {
    if (!key || !hasRecentSelectionIntent()) return;
    dispatch({ collapsed: false, sectionId: selectionSection.id, type: "panels.setSectionCollapsed" });
    // Wait for an expanded section to mount and lay out its controls.
    const timer = window.setTimeout(() => {
      const section = document.querySelector(`[data-toolcraft-controls-section-anchor="toolcraft-controls-section-${selectionSection.id}"]`);
      let scroller = section?.parentElement ?? null;
      while (scroller && !/(auto|scroll)/u.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (!section || !scroller) return;
      const view = scroller.getBoundingClientRect();
      const box = section.getBoundingClientRect();
      if (box.top >= view.top && box.bottom <= view.bottom) return;
      scroller.scrollTo({ behavior: "smooth", top: scroller.scrollTop + box.top - view.top });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [dispatch, key]);
  return null;
}

// Set once this browser has had its one-time switch to Reel (v4.8).
const reelSwitchKey = "posta:reel-default:v1";

/**
 * Reel became the default in v4.7, but workspaces saved before then were
 * Carousels because that was the old default. The first time a browser opens
 * v4.8 or later, a saved Carousel switches to Reel once (no undo step, it
 * isn't the user's edit). After that the chosen format is always kept.
 */
function ReelDefaultHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  useEffect(() => {
    try {
      if (localStorage.getItem(reelSwitchKey)) return;
      localStorage.setItem(reelSwitchKey, "1");
    } catch {
      return; // Without storage it couldn't stay one-time.
    }
    const state = store.getState();
    const deck = readDeck(state.values, state.mediaAssets as readonly MediaAsset[]);
    if (deck.format !== "carousel") return;
    const { height, width } = slideFormats.reel;
    dispatch({ mode: state.canvas.mode, size: { height, unit: "px", width }, type: "canvas.applySettings" });
    dispatch({ history: "skip", target: postaTargets.deck, type: "controls.setValue", value: { ...deck, format: "reel" } });
    fitWholeDeckNext();
    dispatch({ type: "canvas.center" });
  }, [dispatch, store]);
  return null;
}

export function EditorHosts() {
  return (
    <>
      <MediaLibraryHost />
      <BrandUploadsHost />
      <LogoMigrationHost />
      <ReelDefaultHost />
      <SelectionRevealHost />
    </>
  );
}
