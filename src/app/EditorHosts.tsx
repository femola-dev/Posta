// Editor behavior that must not depend on a panel section being expanded
// (collapsed sections unmount): the media file input and library popup, the
// logo and font file inputs, the Layers popover, upgrading work saved by older versions, starting
// with every section but Insert collapsed, opening Selection for whatever was
// just added or picked, bringing a new slide into view, and asking the browser
// to keep storage once something is uploaded. Mounted in the top-left chrome slot.

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";

import { selectionTarget } from "../posta/layout";
import { upgradeWorkspace } from "../posta/deck-migrations";
import { postaTargets, readDeck, type MediaAsset } from "../posta/slide-model";
import { requestPersistentStorage } from "../posta/storage-persistence";
import { BrandUploadsHost } from "./BrandKit";
import { LayersPopoverHost } from "./LayersPopover";
import { LogoMigrationHost } from "./LogoControl";
import { MediaLibraryHost } from "./MediaLibrary";
import { gifActionSection, insertSection, selectionSection } from "./posta-controls";
import { SlideDeleteDialogHost } from "./slide-delete";
import { hasRecentSelectionIntent, markSelectionIntent } from "./selection-intent";
import { registerWorkspaceStore } from "./project-transfer";
import { ProjectHost } from "./ProjectMenuItems";
import { useToolcraftSourceAssetCoordinator } from "@/toolcraft/runtime/react/app-shell/toolcraft-source-asset-context";

function selectionKey(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const { element, id, slideId } = value as { element?: unknown; id?: unknown; slideId?: unknown };
  if (typeof element !== "string" || element === "slide") return null;
  return `${String(slideId)}:${element}:${typeof id === "string" ? id : ""}`;
}

/** How far a revealed slide stays from the rulers and the panel (CSS px). */
const revealMargin = 24;
const revealMs = 320;

/**
 * When slides are added (the count stepper, Duplicate, Insert before/after,
 * a paste or Redo), glides the canvas just far enough that the newest one
 * sits in the free area: right of the left ruler and left of the controls
 * panel, never under it. Zoom stays as it is; a slide already in view, the
 * workspace opening and removed slides leave the view alone. Reduce motion
 * jumps instead of gliding, and a pan or Center canvas during the glide wins.
 */
function NewSlideRevealHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  // Only the deck value: drags and typing change other values every frame.
  const deckValue = useToolcraftSelector((state) => state.values[postaTargets.deck]);
  const ids = useMemo(() => readDeck({ [postaTargets.deck]: deckValue }, store.getState().mediaAssets as readonly MediaAsset[]).slides.map((slide) => slide.id).join(" "), [deckValue, store]);
  const previous = useRef<Set<string> | null>(null);
  useEffect(() => {
    const current = ids ? ids.split(" ") : [];
    const before = previous.current;
    previous.current = new Set(current);
    if (!before) return;
    const added = current.map((id, index) => ({ id, index })).filter(({ id }) => !before.has(id)).at(-1);
    if (!added) return;
    let frame = 0;
    // Two frames: the canvas lays the new slide out first.
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => {
      const slide = document.querySelector(`[data-posta-slide="${added.index + 1}"]`)?.getBoundingClientRect();
      const viewport = document.querySelector('[data-slot="toolcraft-runtime-canvas"]')?.getBoundingClientRect();
      if (!slide || !viewport || slide.width === 0) return;
      const panel = document.querySelector("[data-toolcraft-controls-panel-shell]")?.getBoundingClientRect();
      const left = viewport.left + 24 + revealMargin;
      const right = panel && panel.width > 0 && panel.left > viewport.left + viewport.width / 2 ? panel.left - revealMargin : viewport.right - revealMargin;
      // Too wide to fit: line its left edge up instead.
      const dx = slide.left < left || slide.width > right - left ? left - slide.left : slide.right > right ? right - slide.right : 0;
      if (Math.abs(dx) < 1) return;
      const start = store.getState().canvas.offset;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) { dispatch({ offset: { x: start.x + dx, y: start.y }, type: "canvas.setOffset" }); return; }
      const began = performance.now();
      let last = start;
      const step = (time: number) => {
        // Anything else moving the view (a pan, Center canvas, zoom) ends the glide.
        const now = store.getState().canvas.offset;
        if (now.x !== last.x || now.y !== last.y) return;
        const t = Math.min(1, (time - began) / revealMs);
        const eased = 1 - (1 - t) ** 3;
        last = { x: start.x + dx * eased, y: start.y };
        dispatch({ offset: last, type: "canvas.setOffset" });
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }); });
    return () => cancelAnimationFrame(frame);
  }, [dispatch, ids, store]);
  return null;
}

// Once per page load, not again when the editor remounts.
let sectionsCollapsedOnOpen = false;

/**
 * Posta opens with every panel section collapsed except Insert, whatever was
 * open when it was last used. The Export GIF action lives in the Export menu,
 * so its section is left alone.
 */
function CollapseSectionsOnOpenHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  // Before the first paint: sections never flash open, and nothing (a click,
  // a test expanding sections) can land before the collapse.
  useLayoutEffect(() => {
    if (sectionsCollapsedOnOpen) return;
    sectionsCollapsedOnOpen = true;
    for (const section of store.getState().schema.panels.controls?.sections ?? []) {
      if (section.id === insertSection.id || section.id === gifActionSection.id) continue;
      dispatch({ collapsed: true, sectionId: section.id, type: "panels.setSectionCollapsed" });
    }
  }, [dispatch, store]);
  return null;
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

/**
 * Brings work saved by an older Posta up to the current format once, when
 * the workspace opens (deck-migrations.ts). Not the user's edit: no undo step.
 */
function DataMigrationHost() {
  const store = useToolcraftStore();
  const dispatch = useToolcraftDispatch();
  useEffect(() => {
    const state = store.getState();
    const upgrade = upgradeWorkspace(state.values, state.mediaAssets as readonly MediaAsset[], state.canvas.size);
    if (!upgrade) return;
    if (upgrade.canvasSize) {
      dispatch({ mode: state.canvas.mode, size: { ...upgrade.canvasSize, unit: "px" }, type: "canvas.applySettings" });
      dispatch({ type: "canvas.center", wholeDeck: true });
    }
    dispatch({ history: "skip", target: postaTargets.deck, type: "controls.setValue", value: upgrade.deck });
    if (upgrade.layoutValue !== null) dispatch({ history: "skip", target: postaTargets.layout, type: "controls.setValue", value: upgrade.layoutValue });
  }, [dispatch, store]);
  return null;
}

/**
 * The first time media, a logo or a font is uploaded, asks the browser to keep
 * Posta's storage
 * (storage-persistence.ts). Files restored with the workspace don't count.
 */
function StorageSafetyHost() {
  const store = useToolcraftStore();
  const coordinator = useToolcraftSourceAssetCoordinator();
  useEffect(() => {
    let timer = 0;
    const collect = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void coordinator.collectUnused?.().catch(() => undefined); }, 300);
    };
    // Includes an empty library on startup; Undo and other tabs remain roots.
    collect();
    const unsubscribe = store.subscribeSelector((state) => [state.mediaAssets, state.history], collect, (a, b) => a.every((value, index) => value === b[index]));
    return () => { unsubscribe(); window.clearTimeout(timer); };
  }, [coordinator, store]);
  useEffect(() => {
    registerWorkspaceStore(store);
    const restored = new Set(store.getCommittedState().mediaAssets.map((asset) => asset.id));
    const unsubscribe = store.subscribe(() => {
      if (store.getCommittedState().mediaAssets.every((asset) => restored.has(asset.id))) return;
      unsubscribe();
      void requestPersistentStorage();
    });
    return unsubscribe;
  }, [store]);
  return null;
}

export function EditorHosts() {
  const store = useToolcraftStore();
  return (
    <>
      <SlideDeleteDialogHost getState={store.getState} />
      <StorageSafetyHost />
      <ProjectHost />
      <MediaLibraryHost />
      <BrandUploadsHost />
      <LogoMigrationHost />
      <DataMigrationHost />
      <CollapseSectionsOnOpenHost />
      <SelectionRevealHost />
      <NewSlideRevealHost />
      <LayersPopoverHost />
    </>
  );
}
