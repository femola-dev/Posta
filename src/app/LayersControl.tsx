// Layers: the elements on the selected slide, front to back. Click a row to
// select it (even a locked or hidden one), drag a row up to bring that
// element forward or down to send it back (Alt+Arrow Up/Down from the
// keyboard), the eye hides it (hidden layers are neither shown nor exported)
// and the lock keeps it from being picked or moved on the canvas. Each change
// is one undo step.

import { Eye, EyeOff, GripVertical, Lock, LockOpen } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button } from "@/toolcraft/ui";

import { isHidden, isLocked, moveLayerTo, orderedElements, sameRef, selectionFromRefs, selectionRefs, toggleLayerFlag } from "../posta/elements";
import type { ElementRef, SlideLayout } from "../posta/layout";
import { postaTargets } from "../posta/slide-model";
import { readEditorContext } from "./editor-context";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./PanelControls.module.css";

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

// A press that moves this far (CSS px) is a drag, not a click.
const dragThreshold = 4;

export function LayersControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  // The row being dragged: its list position and how far it has moved.
  const [drag, setDrag] = useState<{ dy: number; index: number; rowHeight: number } | null>(null);
  const press = useRef<{ index: number; moved: boolean; pointerId: number; rowHeight: number; startY: number } | null>(null);
  // Layers belong to one slide: shown only while a slide, or something on it,
  // is selected (with nothing selected the context falls back to slide 1).
  const picked = state.values[postaTargets.selection] as { slideId?: unknown; slideIds?: unknown } | null | undefined;
  const severalSlides = Array.isArray(picked?.slideIds) && picked.slideIds.length > 1;
  if (!slide || picked?.slideId !== slide.id || severalSlides) return null;
  // Front first, like Figma's layer list.
  const layers = orderedElements(layout).reverse();
  if (layers.length === 0) return null;
  const selected = selectionRefs(selection);
  const toggle = (ref: ElementRef, flag: "hidden" | "locked") => {
    const turningOn = flag === "hidden" ? !isHidden(layout, ref) : !isLocked(layout, ref);
    writeSlideLayout(dispatch, layoutValue, slide.id, toggleLayerFlag(layout, ref, flag), {
      label: flag === "hidden" ? (turningOn ? "Hide layer" : "Show layer") : (turningOn ? "Lock layer" : "Unlock layer"),
    });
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
    <div className={`${styles.stack} ${styles.layers}`} data-posta-layers="">
      <span className={styles.subTitle}>Layers · slide {slide.index + 1}</span>
      <ul aria-label={`Layers on slide ${slide.index + 1}`} className={styles.layerList}>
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
                onClick={() => { if (!press.current?.moved) writeSelection(dispatch, selectionFromRefs(slide.id, [ref])); }}
                onKeyDown={(event) => {
                  // Alt+Up brings it forward, Alt+Down sends it back.
                  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                  event.preventDefault();
                  reorder(index, index + (event.key === "ArrowUp" ? -1 : 1));
                }}
                title={`${name} (drag up or down to change its order)`} type="button">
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
    </div>
  );
}
