// Layers: the elements on the selected slide, front to back. Click a row to
// select it (even a locked or hidden one), the eye hides it (hidden layers
// are neither shown nor exported) and the lock keeps it from being picked or
// moved on the canvas. Each change is one undo step.

import { Eye, EyeOff, Lock, LockOpen } from "lucide-react";

import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { Button } from "@/toolcraft/ui";

import { isHidden, isLocked, orderedElements, sameRef, selectionFromRefs, selectionRefs, toggleLayerFlag } from "../posta/elements";
import type { ElementRef, SlideLayout } from "../posta/layout";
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

export function LayersControl({ dispatch, state }: ToolcraftCustomControlRendererProps) {
  const { layout, layoutValue, selection, slide } = readEditorContext(state);
  if (!slide) return null;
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
  return (
    <div className={`${styles.stack} ${styles.layers}`} data-posta-layers="">
      <span className={styles.subTitle}>Layers · slide {slide.index + 1}</span>
      <ul aria-label={`Layers on slide ${slide.index + 1}`} className={styles.layerList}>
        {layers.map((ref) => {
          const name = layerName(layout, ref);
          const hidden = isHidden(layout, ref);
          const locked = isLocked(layout, ref);
          const active = selected.some((item) => sameRef(item, ref));
          return (
            <li className={styles.layerRow} data-active={active ? "" : undefined} data-hidden={hidden ? "" : undefined} key={`${ref.element}:${ref.id}`}>
              <button aria-pressed={active} className={styles.layerName} data-posta-layer-name="" onClick={() => writeSelection(dispatch, selectionFromRefs(slide.id, [ref]))} title={name} type="button">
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
