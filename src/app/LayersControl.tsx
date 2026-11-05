// Layers: the elements on the selected slide, front to back, in a popover
// beside the controls panel (LayersPopover.tsx). Click a row to
// select it (even a locked or hidden one), Shift- or Cmd-click rows to select
// several, then duplicate, bring forward, send backward or delete them from
// the title row's buttons or the canvas's keys (Cmd+D, Cmd+] / Cmd+[ with
// Shift for front and back, Delete). Drag a row up to bring that
// element forward or down to send it back (Alt+Arrow Up/Down from the
// keyboard), the eye hides it (hidden layers are neither shown nor exported)
// and the lock keeps it from being picked or moved on the canvas. Each change
// is one undo step.

import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, Lock, LockOpen } from "lucide-react";
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import type { ToolcraftCommand, ToolcraftState } from "@/toolcraft/runtime/state/types";
import { Button, PanelAssetIcon } from "@/toolcraft/ui";

import {
  arrangeLayers, copyElements, isHidden, isLocked, moveLayerTo, orderedElements, pasteElements, removeElements, sameRef,
  selectionFromRefs, selectionRefs, toggleInSelection, toggleLayerFlag, type LayerMove,
} from "../posta/elements";
import type { ElementRef, SlideLayout } from "../posta/layout";
import { postaTargets } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";
import trashIcon from "./panel-icons/trash-can.svg?raw";

function layerName(layout: SlideLayout, ref: ElementRef): string {
  switch (ref.element) {
    case "text": {
      const text = layout.texts.find((box) => box.id === ref.id)?.text.trim().split("\n")[0] ?? "";
      return text ? `Text · ${text}` : "Text";
    }
    case "vector": {
      const vector = layout.vectors?.find((item) => item.id === ref.id);
      if (!vector) return "Shape";
      const name = (vector.kind === "icon" ? vector.shape.split(":").pop()! : vector.shape).replace(/[-_]+/gu, " ");
      return `${vector.kind === "icon" ? "Icon" : vector.kind === "svg" ? "SVG" : "Shape"} · ${name}`;
    }
    case "media": return "Media frame";
    case "logo": return "Logo";
  }
}

/** The slide whose layers are listed: one slide, or something on it, must be
    selected (with nothing selected the editor context falls back to slide 1). */
export function listedLayersSlide(state: ToolcraftState): { index: number } | null {
  const { slide } = readEditorContext(state);
  const picked = state.values[postaTargets.selection] as { slideId?: unknown; slideIds?: unknown } | null | undefined;
  const severalSlides = Array.isArray(picked?.slideIds) && picked.slideIds.length > 1;
  return slide && picked?.slideId === slide.id && !severalSlides ? slide : null;
}

type Dispatch = (command: ToolcraftCommand) => void;
type LayersAction = "duplicate" | "delete" | LayerMove;

const arrangeLabels: Readonly<Record<LayerMove, string>> = {
  back: "Send to back", backward: "Send backward", forward: "Bring forward", front: "Bring to front",
};

/**
 * What the selected elements can do from Layers, the same edits as the
 * canvas's keys (SlideEditor.tsx): each returns a run function, or null when
 * it would change nothing (forward at the front, nothing selected).
 */
function layersActions(dispatch: Dispatch, state: ToolcraftState): Readonly<Record<LayersAction, (() => void) | null>> | null {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  const refs = selectionRefs(selection);
  if (!slide || refs.length === 0 || !listedLayersSlide(state)) return null;
  const several = refs.length > 1;
  const arrange = (move: LayerMove) => {
    const next = arrangeLayers(layout, refs, move);
    return next === layout ? null : () => writeSlideLayout(dispatch, layoutValue, slide.id, next, { label: arrangeLabels[move] });
  };
  return {
    back: arrange("back"),
    backward: arrange("backward"),
    delete: () => {
      writeSlideLayout(dispatch, layoutValue, slide.id, removeElements(layout, refs), { label: several ? "Delete elements" : refs[0]!.element === "text" ? "Delete text" : "Delete element" });
      writeSelection(dispatch, { element: "slide", slideId: slide.id });
    },
    duplicate: () => {
      const copied = pasteElements(layout, copyElements(layout, refs), { x: 24, y: 24 });
      writeSlideLayout(dispatch, layoutValue, slide.id, copied.layout, { label: several ? "Duplicate elements" : "Duplicate element" });
      writeSelection(dispatch, selectionFromRefs(slide.id, copied.refs));
    },
    forward: arrange("forward"),
    front: arrange("front"),
  };
}

const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl+";

/** The title row's buttons for the selected layers: duplicate, forward, backward, delete. */
export function LayersActions({ dispatch, state }: Readonly<{ dispatch: Dispatch; state: ToolcraftState }>) {
  const actions = layersActions(dispatch, state);
  if (!actions) return null;
  const count = selectionRefs(readEditorContext(state).selection).length;
  const what = count > 1 ? `${count} layers` : "layer";
  const button = (action: LayersAction, label: string, keys: string, icon: ReactNode) => (
    <Button aria-label={`${label} ${what}`} disabled={!actions[action]} onClick={() => actions[action]?.()} size="icon-xs"
      title={`${label} (${keys})`} type="button" variant="ghost">
      {icon}
    </Button>
  );
  return (
    <div aria-label="Selected layers" className={styles.layersActions} data-posta-layers-actions="" role="toolbar">
      {button("duplicate", "Duplicate", `${mod}D`, <Copy />)}
      {button("forward", "Bring forward", `${mod}]`, <ArrowUp />)}
      {button("backward", "Send backward", `${mod}[`, <ArrowDown />)}
      {button("delete", "Delete", "Delete", <PanelAssetIcon size={14} src={trashIcon} />)}
    </div>
  );
}

// A press that moves this far (CSS px) is a drag, not a click.
const dragThreshold = 4;

export function LayersList({ dispatch, state }: Readonly<{ dispatch: Dispatch; state: ToolcraftState }>) {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  // The row being dragged: its list position and how far it has moved.
  const [drag, setDrag] = useState<{ dy: number; index: number; rowHeight: number } | null>(null);
  const press = useRef<{ index: number; moved: boolean; pointerId: number; rowHeight: number; startY: number } | null>(null);
  // Layers belong to one slide: shown only while a slide, or something on it,
  // is selected (with nothing selected the context falls back to slide 1).
  const picked = state.values[postaTargets.selection] as { slideId?: unknown; slideIds?: unknown } | null | undefined;
  const severalSlides = Array.isArray(picked?.slideIds) && picked.slideIds.length > 1;
  if (!slide || picked?.slideId !== slide.id || severalSlides) {
    return <p className={styles.hint} data-posta-layers-empty="">{severalSlides ? "Select one slide to see its layers." : "Select a slide to see its layers."}</p>;
  }
  // Front first, like Figma's layer list.
  const layers = orderedElements(layout).reverse();
  if (layers.length === 0) {
    return <p className={styles.hint} data-posta-layers-empty="">Slide {slide.index + 1} is empty. Add text, media, shapes or icons from Insert.</p>;
  }
  const selected = selectionRefs(selection);
  const toggle = (ref: ElementRef, flag: "hidden" | "locked") => {
    const turningOn = flag === "hidden" ? !isHidden(layout, ref) : !isLocked(layout, ref);
    writeSlideLayout(dispatch, layoutValue, slide.id, toggleLayerFlag(layout, ref, flag), {
      label: flag === "hidden" ? (turningOn ? "Hide layer" : "Show layer") : (turningOn ? "Lock layer" : "Unlock layer"),
    });
  };
  // The canvas's keys, while focus is on a row (a clicked row has it in Chrome).
  const onListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const command = event.metaKey || event.ctrlKey;
    const action: LayersAction | null =
      event.key === "Delete" || event.key === "Backspace" ? "delete"
      : command && event.key.toLowerCase() === "d" ? "duplicate"
      : command && event.code === "BracketRight" ? (event.shiftKey ? "front" : "forward")
      : command && event.code === "BracketLeft" ? (event.shiftKey ? "back" : "backward")
      : null;
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    layersActions(dispatch, state)?.[action]?.();
  };
  // List rows are front first; the stored order is back to front.
  const reorder = (listFrom: number, listTo: number) => {
    const target = Math.max(0, Math.min(layers.length - 1, listTo));
    const ref = layers[listFrom];
    if (!ref || target === listFrom) return;
    writeSlideLayout(dispatch, layoutValue, slide.id, moveLayerTo(layout, ref, layers.length - 1 - target), {
      label: target < listFrom ? "Bring forward" : "Send backward",
    });
  };
  const dropIndex = drag ? Math.max(0, Math.min(layers.length - 1, drag.index + Math.round(drag.dy / drag.rowHeight))) : null;
  const dragHandlers = (index: number) => ({
    onPointerCancel: () => { press.current = null; setDrag(null); },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      const row = event.currentTarget.closest("li");
      press.current = { index, moved: false, pointerId: event.pointerId, rowHeight: row?.getBoundingClientRect().height || 28, startY: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const current = press.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const dy = event.clientY - current.startY;
      if (!current.moved && Math.abs(dy) < dragThreshold) return;
      current.moved = true;
      setDrag({ dy, index: current.index, rowHeight: current.rowHeight });
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      const current = press.current;
      if (!current || current.pointerId !== event.pointerId) return;
      setDrag(null);
      if (current.moved) reorder(current.index, current.index + Math.round((event.clientY - current.startY) / current.rowHeight));
      // The click that ends a drag doesn't select; the next press counts again.
      setTimeout(() => { press.current = null; });
    },
  });
  return (
    <ul aria-label={`Layers on slide ${slide.index + 1}`} className={styles.layerList} onKeyDown={onListKeyDown}>
        {layers.map((ref, index) => {
          const name = layerName(layout, ref);
          const hidden = isHidden(layout, ref);
          const locked = isLocked(layout, ref);
          const active = selected.some((item) => sameRef(item, ref));
          const dragging = drag?.index === index;
          // Rows between the dragged row and where it would land make room for it.
          const shift = drag && dropIndex !== null && !dragging
            ? (index > drag.index && index <= dropIndex ? -drag.rowHeight : index < drag.index && index >= dropIndex ? drag.rowHeight : 0)
            : 0;
          return (
            <li className={styles.layerRow} data-active={active ? "" : undefined} data-dragging={dragging ? "" : undefined}
              data-hidden={hidden ? "" : undefined} data-posta-layer={`${ref.element}:${ref.id}`} key={`${ref.element}:${ref.id}`}
              style={dragging ? { transform: `translateY(${drag.dy}px)` } : shift ? { transform: `translateY(${shift}px)` } : undefined}>
              <span aria-hidden className={styles.layerGrip} {...dragHandlers(index)} title="Drag up to bring forward, down to send back">
                <GripVertical />
              </span>
              <button aria-pressed={active} className={styles.layerName} data-posta-layer-name="" {...dragHandlers(index)}
                onClick={(event) => {
                  if (press.current?.moved) return;
                  // Shift- or Cmd-click adds the row to the selection or takes it out, as on the canvas.
                  const adding = event.shiftKey || event.metaKey || event.ctrlKey;
                  writeSelection(dispatch, adding ? toggleInSelection(selection, ref, slide.id) : selectionFromRefs(slide.id, [ref]));
                }}
                onKeyDown={(event) => {
                  // Alt+Up brings it forward, Alt+Down sends it back.
                  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                  event.preventDefault();
                  reorder(index, index + (event.key === "ArrowUp" ? -1 : 1));
                }}
                title={`${name} (Shift-click to select several; drag up or down to change the order)`} type="button">
                {name}
              </button>
              <Button aria-label={`${hidden ? "Show" : "Hide"} ${name}`} aria-pressed={hidden} onClick={() => toggle(ref, "hidden")} size="icon-xs" title={hidden ? "Show (hidden layers aren't exported)" : "Hide"} type="button" variant="ghost">
                {hidden ? <EyeOff /> : <Eye />}
              </Button>
              <Button aria-label={`${locked ? "Unlock" : "Lock"} ${name}`} aria-pressed={locked} onClick={() => toggle(ref, "locked")} size="icon-xs" title={locked ? "Unlock" : "Lock: can't be picked or moved on the slide"} type="button" variant="ghost">
                {locked ? <Lock /> : <LockOpen />}
              </Button>
            </li>
          );
        })}
    </ul>
  );
}
