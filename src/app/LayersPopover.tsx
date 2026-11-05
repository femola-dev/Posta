// Layers in a popover pinned beside the controls panel, so reordering, hiding
// or locking layers never means scrolling the panel past Selection's other
// controls. It shows by itself while an element on a slide is selected and
// goes when the selection does (a click on the slide's background, Escape).
//
// It sits level with the top of the Selection section, on the panel's left,
// in the Insert popovers' glass surface, and stays pinned at that height:
// scrolling the panel doesn't move it. After each new selection it follows the
// section only for the moment the panel takes to bring that selection's
// controls into view (EditorHosts.tsx).

import { useEffect, useMemo, useState } from "react";

import { useToolcraftDispatch, useToolcraftSelector } from "@/toolcraft/runtime/react";
import type { ToolcraftState } from "@/toolcraft/runtime/state/types";
import { Popover, PopoverContent } from "@/toolcraft/ui";

import { postaTargets } from "../posta/slide-model";
import { LayersActions, LayersList, listedLayersSlide } from "./LayersControl";
import { selectionSection } from "./posta-controls";
import styles from "./PanelControls.module.css";

const selectionSectionElement = () =>
  document.querySelector(`[data-toolcraft-controls-section-anchor="toolcraft-controls-section-${selectionSection.id}"]`);

// How long the panel may take to scroll a new selection's controls into view
// (a 150 ms wait, then a smooth scroll) before the popover pins its height.
const settleMs = 700;

/** Which element (not a whole slide) is selected, or null. */
function selectedElementKey(state: ToolcraftState): string | null {
  const value = state.values[postaTargets.selection] as { element?: unknown; id?: unknown; items?: unknown; slideId?: unknown } | null | undefined;
  if (typeof value?.element !== "string" || value.element === "slide") return null;
  return `${String(value.slideId)}:${value.element}:${typeof value.id === "string" ? value.id : Array.isArray(value.items) ? value.items.length : ""}`;
}

// The list only needs the work and the selection; view changes (zoom, pan)
// don't redraw it.
const sameWork = (previous: ToolcraftState, next: ToolcraftState) =>
  previous.values === next.values && previous.mediaAssets === next.mediaAssets;

function LayersPopoverContent() {
  const dispatch = useToolcraftDispatch();
  const state = useToolcraftSelector((value) => value, sameWork);
  const slide = listedLayersSlide(state);
  return (
    <>
      <div className={styles.layersPopoverHeader}>
        <span className={styles.subTitle}>{slide ? `Layers · slide ${slide.index + 1}` : "Layers"}</span>
        <LayersActions dispatch={dispatch} state={state} />
      </div>
      <LayersList dispatch={dispatch} state={state} />
    </>
  );
}

/** A spot beside the panel, level with where the Selection section's top was. */
function pinnedAnchor(top: number) {
  return {
    getBoundingClientRect: () => {
      // The section's own left edge, read live, so the gap matches while following it.
      const section = selectionSectionElement()?.getBoundingClientRect();
      return new DOMRect(section?.left ?? window.innerWidth, top, section?.width ?? 0, 0);
    },
  };
}

/** Mounted with the editor hosts, outside the panel, so presses in it never reach the panel. */
export function LayersPopoverHost() {
  const key = useToolcraftSelector(selectedElementKey);
  const open = key !== null;
  // null: following the Selection section while the panel settles.
  const [pinnedTop, setPinnedTop] = useState<number | null>(null);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-posta-layers-open", open);
  }, [open]);
  // Each new selection may scroll the panel to Selection: follow the section
  // until that's done, then stay at its height.
  useEffect(() => {
    setPinnedTop(null);
    if (key === null) return;
    const timer = window.setTimeout(() => {
      const section = selectionSectionElement()?.getBoundingClientRect();
      if (section) setPinnedTop(section.top);
    }, settleMs);
    return () => window.clearTimeout(timer);
  }, [key]);
  // As tall as its layers need, up to the Selection section's own height;
  // only then does the list scroll.
  const [maxHeight, setMaxHeight] = useState<number | null>(null);
  useEffect(() => {
    const section = open ? selectionSectionElement() : null;
    if (!section) return;
    const measure = () => setMaxHeight(Math.round(section.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, [open]);
  const anchor = useMemo(() => (pinnedTop === null ? selectionSectionElement : pinnedAnchor(pinnedTop)), [pinnedTop]);
  return (
    // Shown and hidden by the selection alone: clicks elsewhere, focus moving
    // away and Escape inside it leave it as it is.
    <Popover modal={false} onOpenChange={() => undefined} open={open}>
      <PopoverContent
        align="start"
        anchor={anchor}
        aria-label="Layers"
        className={`toolcraft-panel-surface ${styles.glassPopover} ${styles.layersPopover}`}
        data-posta-layers=""
        // Focus stays on the canvas, so Delete, arrows and shortcuts keep working there.
        finalFocus={false}
        initialFocus={false}
        side="left"
        style={maxHeight === null ? undefined : { maxHeight: `min(${maxHeight}px, var(--available-height))` }}
        // 12 px from the panel, like the Insert popovers (the section spans the panel's width).
        sideOffset={12}
      >
        <LayersPopoverContent />
      </PopoverContent>
    </Popover>
  );
}
