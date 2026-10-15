// The on-canvas editor for one slide: click to select the photo/video, a text
// box, a shape, a media frame or a logo; shift-click to select several and
// move them together; drag the corner to resize one; double-click a text box
// to type into it live. Logos dragged from Insert > Brand drop here.
// Everything here is editor chrome laid over the canvas; exports never
// include it.

import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef } from "react";

import type { ToolcraftCommand } from "@/toolcraft/runtime/state/types";

import type { MediaFrame, MediaItem } from "../posta/media-frame";
import { setEditingTextId } from "../posta/editor-ui";
import {
  boundsOf,
  moveElements,
  resizeFromEdge,
  type FrameEdge,
  removeElements,
  sameRef,
  selectionFromRefs,
  selectionRefs,
  toggleInSelection,
} from "../posta/elements";
import { cssFontFamily } from "../posta/font-library";
import {
  clamp,
  isTextColorRole,
  pixelGridSize,
  removeTextBox,
  resolveLetterSpacing,
  resolveLineHeight,
  updateTextBox,
  type ElementRef,
  type LogoItem,
  type Selection,
  type SlideLayout,
  type TextBox,
  type TextColorRole,
  type VectorElement,
} from "../posta/layout";
import { textBoxFont, wrapText } from "../posta/render-slide";
import { logoDragType } from "./logo-placement";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./SlideEditor.module.css";

type Frame = Readonly<{ height: number; width: number }>;

export type SlideEditorProps = Readonly<{
  colors: Readonly<Record<TextColorRole, string>>;
  dispatch: React.Dispatch<ToolcraftCommand>;
  editingId: string | null;
  frame: Frame;
  // Whether this slide holds a photo or video (clicking it selects the media).
  hasMedia: boolean;
  layout: SlideLayout;
  layoutValue: unknown;
  // Placed size of the photo/video in slide pixels, for dragging it.
  mediaSize: Readonly<{ height: number; width: number }> | null;
  // A logo file dragged from Insert > Brand was dropped at this point (slide pixels).
  onDropLogo: (assetId: string, point: Readonly<{ x: number; y: number }>) => void;
  // This slide is the selected one (what export saves and the panel edits).
  selected: boolean;
  selection: Selection;
  slideId: string;
  // Canvas zoom in percent; keeps outlines and handles the same size on screen.
  zoom: number;
  snapToGrid?: boolean;
}>;

type Drag =
  | Readonly<{ kind: "logo-move" | "logo-resize"; logo: LogoItem }>
  | Readonly<{ kind: "frame-move" | "frame-resize"; frame: MediaItem }>
  | Readonly<{ kind: "media"; origin: { x: number; y: number } }>
  | Readonly<{ box: TextBox; kind: "move" | "resize" }>
  // A text box's side or corner, dragged from its edge zone.
  | Readonly<{ box: TextBox; edge: FrameEdge; kind: "text-edge" }>
  | Readonly<{ kind: "vector-move" | "vector-resize"; vector: VectorElement }>
  // Several selected elements moving together, from where they started.
  | Readonly<{ kind: "group"; layout: SlideLayout; refs: readonly ElementRef[] }>;

const nudgeKeys: Readonly<Record<string, readonly [number, number]>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};

const dragThreshold = 3;
let gestureCounter = 0;

const percent = (value: number, total: number) => `${(value / total) * 100}%`;

function boxStyle(box: MediaFrame, frame: Frame): CSSProperties {
  return {
    height: percent(box.height, frame.height),
    left: percent(box.x, frame.width),
    top: percent(box.y, frame.height),
    width: percent(box.width, frame.width),
  };
}

/** Auto height: keeps the width, and the height fits the wrapped lines. */
function fitTextHeight(box: TextBox): Pick<TextBox, "height" | "y"> {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return { height: box.height, y: box.y };
  ctx.font = textBoxFont(box);
  ctx.letterSpacing = `${resolveLetterSpacing(box)}px`;
  const lines = wrapText((line) => ctx.measureText(line).width, box.text, box.width);
  const height = Math.max(16, Math.ceil(Math.max(1, lines.length) * resolveLineHeight(box)));
  return {
    height,
    y: box.verticalAlign === "middle" ? box.y + (box.height - height) / 2 : box.verticalAlign === "bottom" ? box.y + box.height - height : box.y,
  };
}

// Text box edge zones: hover for a resize cursor, drag to resize from that
// side, double-click to make the box hug its text (sides and corners: auto
// width; top and bottom: auto height), like Figma.
const textEdges: readonly FrameEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
const edgeNames: Readonly<Record<FrameEdge, string>> = {
  e: "right", n: "top", ne: "top-right", nw: "top-left", s: "bottom", se: "bottom-right", sw: "bottom-left", w: "left",
};

/** Auto width: unwrapped lines (up to the slide edge) and their height. */
function fitTextDimensions(box: TextBox, text: string, frame: Frame): Pick<TextBox, "height" | "width" | "x" | "y"> {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return { height: box.height, width: box.width, x: box.x, y: box.y };
  ctx.font = textBoxFont(box);
  ctx.letterSpacing = `${resolveLetterSpacing(box)}px`;
  const maxWidth = Math.max(16, frame.width - box.x);
  const lines = wrapText((line) => ctx.measureText(line).width, text, maxWidth);
  const width = Math.max(16, Math.min(maxWidth, Math.ceil(Math.max(0, ...lines.map((line) => ctx.measureText(line).width)) + 2)));
  const height = Math.max(16, Math.ceil(Math.max(1, lines.length) * resolveLineHeight(box)));
  return {
    height,
    width,
    x: box.align === "center" ? box.x + (box.width - width) / 2 : box.align === "right" ? box.x + box.width - width : box.x,
    y: box.verticalAlign === "middle" ? box.y + (box.height - height) / 2 : box.verticalAlign === "bottom" ? box.y + box.height - height : box.y,
  };
}


export function SlideEditor(props: SlideEditorProps) {
  const { dispatch, editingId, frame, layout, selection, slideId } = props;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const dragRef = useRef<{
    drag: Drag;
    group: string;
    moved: boolean;
    pointerId: number;
    scale: number;
    startX: number;
    startY: number;
  } | null>(null);
  const snap = (value: number) => props.snapToGrid ? Math.round(value / pixelGridSize) * pixelGridSize : Math.round(value);
  const refs = selectionRefs(selection);
  const isSelected = (ref: ElementRef) => refs.some((item) => sameRef(item, ref));
  // Resize handles only for a single selection; a group resizes in Selection.
  const single = refs.length === 1;

  // Slide pixels per screen pixel, including canvas zoom.
  const screenScale = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    return rect && rect.width > 0 ? frame.width / rect.width : 1;
  };

  const write = (next: SlideLayout, label: string, historyGroup?: string) => {
    const current = latest.current;
    writeSlideLayout(current.dispatch, current.layoutValue, current.slideId, next, { historyGroup, label });
  };

  const startDrag = (event: ReactPointerEvent<HTMLElement>, drag: Drag) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureCounter += 1;
    dragRef.current = {
      drag,
      group: `posta-drag-${gestureCounter}`,
      moved: false,
      pointerId: event.pointerId,
      scale: screenScale(),
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dxScreen = event.clientX - state.startX;
    const dyScreen = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dxScreen, dyScreen) < dragThreshold) return;
    state.moved = true;
    const dx = dxScreen * state.scale;
    const dy = dyScreen * state.scale;
    const current = latest.current;
    const { drag } = state;
    if (drag.kind === "group") {
      // The group's box snaps to the grid; everything keeps its spacing.
      const start = boundsOf(drag.layout, drag.refs);
      const offsetX = start ? snap(start.x + dx) - start.x : Math.round(dx);
      const offsetY = start ? snap(start.y + dy) - start.y : Math.round(dy);
      write(moveElements(drag.layout, drag.refs, offsetX, offsetY), "Move elements", state.group);
      return;
    }
    if (drag.kind === "logo-move" || drag.kind === "logo-resize") {
      const width = Math.max(16, snap(drag.logo.width + dx));
      const next = drag.kind === "logo-move"
        ? { ...drag.logo, x: snap(drag.logo.x + dx), y: snap(drag.logo.y + dy) }
        : { ...drag.logo, width, height: width * drag.logo.height / drag.logo.width };
      write({ ...current.layout, logos: current.layout.logos?.map((item) => item.id === next.id ? next : item) }, drag.kind === "logo-move" ? "Move logo" : "Resize logo", state.group);
      return;
    }
    if (drag.kind === "frame-move" || drag.kind === "frame-resize") {
      const next = drag.kind === "frame-move"
        ? { ...drag.frame, x: snap(drag.frame.x + dx), y: snap(drag.frame.y + dy) }
        : { ...drag.frame, width: Math.max(16, snap(drag.frame.width + dx)), height: Math.max(16, snap(drag.frame.height + dy)) };
      write({ ...current.layout, mediaFrames: current.layout.mediaFrames?.map((item) => item.id === next.id ? next : item) }, drag.kind === "frame-move" ? "Move media frame" : "Resize media frame", state.group);
      return;
    }
    if (drag.kind === "media") {
      const media = current.mediaSize;
      if (!media) return;
      // x = slack * (1 + p), so a drag of dx changes p by dx / slack.
      const slackX = (frame.width - media.width) / 2;
      const slackY = (frame.height - media.height) / 2;
      const alignToGrid = (origin: number, delta: number, slack: number) => {
        if (Math.abs(slack) <= 0.5) return origin;
        if (!props.snapToGrid) return clamp(origin + delta / slack, -1, 1);
        return clamp((Math.round((slack * (1 + origin) + delta) / pixelGridSize) * pixelGridSize) / slack - 1, -1, 1);
      };
      const next = {
        x: alignToGrid(drag.origin.x, dx, slackX),
        y: alignToGrid(drag.origin.y, dy, slackY),
      };
      write({ ...current.layout, media: next }, "Move media", state.group);
      return;
    }
    if (drag.kind === "vector-move" || drag.kind === "vector-resize") {
      const next = drag.kind === "vector-move"
        ? { ...drag.vector, x: snap(drag.vector.x + dx), y: snap(drag.vector.y + dy) }
        : { ...drag.vector, width: Math.max(16, snap(drag.vector.width + dx)), height: Math.max(16, snap(drag.vector.height + dy)) };
      write({ ...current.layout, vectors: (current.layout.vectors ?? []).map((item) => item.id === next.id ? next : item) }, drag.kind === "vector-move" ? "Move element" : "Resize element", state.group);
      return;
    }
    if (drag.kind === "text-edge") {
      const next = resizeFromEdge(drag.box, drag.edge, dx, dy, snap);
      write(updateTextBox(current.layout, drag.box.id, next), "Resize text", state.group);
      return;
    }
    if (!("box" in drag)) return;
    const patch =
      drag.kind === "move"
        ? { x: snap(drag.box.x + dx), y: snap(drag.box.y + dy) }
        : { height: Math.max(16, snap(drag.box.height + dy)), width: Math.max(16, snap(drag.box.width + dx)) };
    write(updateTextBox(current.layout, drag.box.id, patch), drag.kind === "move" ? "Move text" : "Resize text", state.group);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const select = (next: Selection) => {
    if (JSON.stringify(next) !== JSON.stringify(latest.current.selection)) writeSelection(dispatch, next);
  };

  /**
   * Pointer down on an element. Shift adds it to the selection (or takes it
   * out); pressing an element of a multi-selection drags the whole group;
   * otherwise it is selected alone and `drag` moves it.
   */
  const onElementDown = (event: ReactPointerEvent<HTMLElement>, ref: ElementRef, drag: Drag) => {
    if (event.button !== 0) return;
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    const current = latest.current;
    if (event.shiftKey) {
      const next = toggleInSelection(current.selection, ref, slideId);
      select(next);
      const nextRefs = selectionRefs(next);
      if (!nextRefs.some((item) => sameRef(item, ref))) {
        // Taken out of the selection: no drag, and the slide keeps the rest.
        event.stopPropagation();
        return;
      }
      startDrag(event, nextRefs.length > 1 ? { kind: "group", layout: current.layout, refs: nextRefs } : drag);
      return;
    }
    const currentRefs = selectionRefs(current.selection);
    if (currentRefs.length > 1 && currentRefs.some((item) => sameRef(item, ref))) {
      startDrag(event, { kind: "group", layout: current.layout, refs: currentRefs });
      return;
    }
    select(selectionFromRefs(slideId, [ref]));
    startDrag(event, drag);
  };

  const onBackgroundDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    // Shift-clicking empty slide space keeps a multi-selection.
    if (event.shiftKey && refs.length > 0) return;
    if (!props.hasMedia) {
      select({ element: "slide", slideId });
      return;
    }
    select({ element: "media", slideId });
    startDrag(event, { kind: "media", origin: layout.media });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId || refs.length === 0) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      write(removeElements(layout, refs), refs.length > 1 ? "Delete elements" : refs[0]!.element === "text" ? "Delete text" : "Delete element");
      select({ element: "slide", slideId });
      return;
    }
    if (event.key === "Enter" && single && refs[0]!.element === "text") {
      event.preventDefault();
      setEditingTextId(refs[0]!.id);
      return;
    }
    const direction = nudgeKeys[event.key];
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const step = props.snapToGrid ? pixelGridSize : event.shiftKey ? 10 : 1;
    // Consecutive nudges of the same selection undo as one step.
    const group = `posta-nudge-${slideId}-${refs.map((ref) => ref.id).join(",")}`;
    write(moveElements(layout, refs, direction[0] * step, direction[1] * step), refs.length > 1 ? "Nudge elements" : "Nudge element", group);
  };

  // Drop a logo file dragged from Insert > Brand.
  const acceptsLogo = (event: React.DragEvent) => event.dataTransfer.types.includes(logoDragType);
  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!acceptsLogo(event)) return;
    event.preventDefault();
    const assetId = event.dataTransfer.getData(logoDragType);
    const rect = rootRef.current?.getBoundingClientRect();
    if (!assetId || !rect || rect.width === 0) return;
    const scale = frame.width / rect.width;
    props.onDropLogo(assetId, { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale });
  };

  const multiBounds = refs.length > 1 ? boundsOf(layout, refs) : null;

  return (
    <div
      aria-label="Slide editor"
      className={styles.root}
      data-media-selected={selection?.element === "media" && !selection.id ? "" : undefined}
      data-slide-selected={props.selected ? "" : undefined}
      data-posta-editor=""
      onDragOver={(event) => {
        if (!acceptsLogo(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
      onPointerCancel={onPointerUp}
      onPointerDown={onBackgroundDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      ref={rootRef}
      style={{ "--posta-ui": 100 / Math.max(1, props.zoom) } as CSSProperties}
      tabIndex={-1}
    >
      {(layout.mediaFrames ?? []).map((item) => {
        const ref = { element: "media", id: item.id } as const;
        return <div key={item.id}
          className={styles.box} data-posta-media-frame={item.id} data-selected={isSelected(ref) ? "" : undefined}
          style={boxStyle(item, frame)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "frame-move", frame: item })}>
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize media frame"
            onPointerDown={(event) => startDrag(event, { kind: "frame-resize", frame: item })} /> : null}
        </div>;
      })}
      {(layout.vectors ?? []).map((vector) => {
        const ref = { element: "vector", id: vector.id } as const;
        return <div key={vector.id} className={styles.box}
          data-posta-vector={vector.id} data-selected={isSelected(ref) ? "" : undefined}
          style={boxStyle(vector, frame)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "vector-move", vector })}
          onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize element"
            onPointerDown={(event) => { event.stopPropagation(); startDrag(event, { kind: "vector-resize", vector }); }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} role="presentation" /> : null}
        </div>;
      })}
      {layout.texts.map((box) => {
        const ref = { element: "text", id: box.id } as const;
        const boxSelected = isSelected(ref);
        const isEditing = box.id === editingId;
        return (
          <div
            className={styles.box}
            data-editing={isEditing ? "" : undefined}
            data-selected={boxSelected ? "" : undefined}
            data-text-box-id={box.id}
            key={box.id}
            onDoubleClick={(event) => {
              event.stopPropagation();
              select(selectionFromRefs(slideId, [ref]));
              setEditingTextId(box.id);
            }}
            onPointerCancel={onPointerUp}
            onPointerDown={(event) => {
              if (isEditing) {
                event.stopPropagation();
                return;
              }
              onElementDown(event, ref, { box, kind: "move" });
            }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            style={boxStyle(box, frame)}
          >
            {isEditing ? (
              <TextBoxInput
                box={box}
                color={isTextColorRole(box.color) ? props.colors[box.color] : box.color}
                frame={frame}
                onDone={(text, group) => {
                  setEditingTextId(null);
                  const current = latest.current;
                  if (text.trim() === "") {
                    write(removeTextBox(current.layout, box.id), "Delete empty text");
                    select(null);
                  } else {
                    // Same history group as the typing, so one undo still reverts the whole edit.
                    write(updateTextBox(current.layout, box.id, { text, ...fitTextDimensions(box, text, frame) }), "Type text", group);
                  }
                  rootRef.current?.focus({ preventScroll: true });
                }}
                onText={(text, height, group) => {
                  const current = latest.current.layout.texts.find((item) => item.id === box.id) ?? box;
                  // Grow the box to fit, like an auto-height text layer.
                  const patch = height > current.height ? { height: Math.ceil(height), text } : { text };
                  write(updateTextBox(latest.current.layout, box.id, patch), "Type text", group);
                }}
                rootRef={rootRef}
              />
            ) : null}
            {!isEditing ? textEdges.map((edge) => (
              <div
                aria-label={`Resize text box from the ${edgeNames[edge]}; double-click to fit the text`}
                className={styles.edge}
                data-edge={edge}
                key={edge}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  const current = latest.current.layout.texts.find((item) => item.id === box.id) ?? box;
                  const hug = edge === "n" || edge === "s" ? fitTextHeight(current) : fitTextDimensions(current, current.text, frame);
                  write(updateTextBox(latest.current.layout, box.id, hug), edge === "n" || edge === "s" ? "Fit text height" : "Fit text to content");
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  setEditingTextId(null);
                  rootRef.current?.focus({ preventScroll: true });
                  // Select it (alone) and resize from this side.
                  if (!boxSelected || !single) select(selectionFromRefs(slideId, [ref]));
                  startDrag(event, { box, edge, kind: "text-edge" });
                }}
                role="presentation"
              />
            )) : null}
            {single && boxSelected && !isEditing ? (
              <div
                aria-label="Resize text box"
                className={styles.handle}
                onDoubleClick={(event) => {
                  // Like the corner zone under it: hug the text.
                  event.stopPropagation();
                  const current = latest.current.layout.texts.find((item) => item.id === box.id) ?? box;
                  write(updateTextBox(latest.current.layout, box.id, fitTextDimensions(current, current.text, frame)), "Fit text to content");
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  startDrag(event, { box, kind: "resize" });
                }}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                role="presentation"
              />
            ) : null}
          </div>
        );
      })}
      {(layout.logos ?? []).map((logo) => {
        const ref = { element: "logo", id: logo.id } as const;
        return <div className={styles.box} data-posta-logo={logo.id} data-selected={isSelected(ref) ? "" : undefined} key={logo.id}
          style={boxStyle(logo, frame)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "logo-move", logo })}>
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize logo"
            onPointerDown={(event) => startDrag(event, { kind: "logo-resize", logo })} /> : null}
        </div>;
      })}
      {multiBounds ? <div aria-hidden className={styles.groupBox} data-posta-group="" style={boxStyle(multiBounds, frame)} /> : null}
    </div>
  );
}

function TextBoxInput({
  box,
  color,
  frame,
  onDone,
  onText,
  rootRef,
}: Readonly<{
  box: TextBox;
  color: string;
  frame: Frame;
  onDone: (text: string, group: string) => void;
  onText: (text: string, height: number, group: string) => void;
  rootRef: React.RefObject<HTMLDivElement | null>;
}>) {
  const ref = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef(`posta-type-${box.id}-${Date.now()}`);
  const doneRef = useRef(false);

  // The text is set once; React never re-renders the editable content, so the
  // caret stays put while typing.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.textContent = box.text;
    element.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (!doneRef.current && ref.current) onDone(ref.current.innerText, groupRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // CSS pixels per slide pixel inside the (possibly zoom-transformed) overlay.
  const cssScale = (rootRef.current?.offsetWidth ?? frame.width) / frame.width;
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(ref.current?.innerText ?? box.text, groupRef.current);
  };

  return (
    <div
      className={styles.editorFrame}
      style={{ justifyContent: box.verticalAlign === "top" ? "flex-start" : box.verticalAlign === "middle" ? "center" : "flex-end" }}
    >
      <div
        aria-label="Text"
        className={styles.editor}
        contentEditable="plaintext-only"
        onBlur={finish}
        onInput={(event) => {
          const element = event.currentTarget;
          onText(element.innerText.replace(/\n$/u, ""), element.scrollHeight / cssScale, groupRef.current);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            ref.current?.blur();
          }
        }}
        onPointerDown={(event) => event.stopPropagation()}
        ref={ref}
        role="textbox"
        spellCheck={false}
        style={{
          color,
          fontFamily: cssFontFamily(box.family, box.fontSource, box.fontFace),
          fontSize: box.fontSize * cssScale,
          fontStyle: box.fontStyle,
          fontWeight: box.fontWeight,
          letterSpacing: resolveLetterSpacing(box) * cssScale,
          lineHeight: `${resolveLineHeight(box) * cssScale}px`,
          textAlign: box.align,
        }}
        suppressContentEditableWarning
      />
    </div>
  );
}
