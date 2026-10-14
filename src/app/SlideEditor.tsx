// The on-canvas editor for one slide: click to select the photo/video or a
// text box, drag to move it, drag the corner to resize a text box, and
// double-click a text box to type into it live. Everything here is editor
// chrome laid over the canvas; exports never include it.

import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef } from "react";

import type { ToolcraftCommand } from "@/toolcraft/runtime/state/types";

import type { MediaFrame, MediaItem } from "../posta/media-frame";
import { setEditingTextId } from "../posta/editor-ui";
import { cssFontFamily } from "../posta/font-library";
import {
  clamp,
  isTextColorRole,
  pixelGridSize,
  removeTextBox,
  resolveLetterSpacing,
  resolveLineHeight,
  updateTextBox,
  updateVector,
  type Selection,
  type SlideLayout,
  type TextBox,
  type TextColorRole,
  type VectorElement,
} from "../posta/layout";
import { textBoxFont, wrapText } from "../posta/render-slide";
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
  logoFrame: MediaFrame | null;
  layoutValue: unknown;
  // Placed size of the photo/video in slide pixels, for dragging it.
  mediaSize: Readonly<{ height: number; width: number }> | null;
  // This slide is the selected one (what export saves and the panel edits).
  selected: boolean;
  selection: Selection;
  slideId: string;
  // Canvas zoom in percent; keeps outlines and handles the same size on screen.
  zoom: number;
  snapToGrid?: boolean;
}>;

type Drag =
  | Readonly<{ kind: "logo-move" | "logo-resize"; frame: MediaFrame }>
  | Readonly<{ kind: "frame-move" | "frame-resize"; frame: MediaItem }>
  | Readonly<{ kind: "media"; origin: { x: number; y: number } }>
  | Readonly<{ box: TextBox; kind: "move" | "resize" }>
  | Readonly<{ kind: "vector-move" | "vector-resize"; vector: VectorElement }>;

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
    if (drag.kind === "logo-move" || drag.kind === "logo-resize") {
      const width = Math.max(16, snap(drag.frame.width + dx));
      const next = drag.kind === "logo-move"
        ? { ...drag.frame, x: snap(drag.frame.x + dx), y: snap(drag.frame.y + dy) }
        : { ...drag.frame, width, height: width * drag.frame.height / drag.frame.width };
      write({ ...current.layout, logoFrame: next }, drag.kind === "logo-move" ? "Move logo" : "Resize logo", state.group);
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
    const current = latest.current.selection;
    const same =
      current?.element === next?.element &&
      current?.slideId === next?.slideId &&
      ((current?.element !== "text" && current?.element !== "media" && current?.element !== "vector") || ((next?.element === "text" || next?.element === "media" || next?.element === "vector") && next.id === current.id));
    if (!same) writeSelection(dispatch, next);
  };

  const onBackgroundDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    if (!props.hasMedia) {
      select({ element: "slide", slideId });
      return;
    }
    select({ element: "media", slideId });
    startDrag(event, { kind: "media", origin: layout.media });
  };

  const onBoxDown = (event: ReactPointerEvent<HTMLDivElement>, box: TextBox) => {
    if (editingId === box.id) {
      event.stopPropagation();
      return;
    }
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    select({ element: "text", id: box.id, slideId });
    startDrag(event, { box, kind: "move" });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId) return;
    if (selection?.element === "logo" && props.logoFrame) {
      const step = props.snapToGrid ? pixelGridSize : event.shiftKey ? 10 : 1;
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (delta) {
        event.preventDefault(); event.stopPropagation();
        write({ ...layout, logoFrame: { ...props.logoFrame, x: props.logoFrame.x + delta[0]!, y: props.logoFrame.y + delta[1]! } }, "Nudge logo", `logo-nudge-${slideId}`);
      }
      return;
    }
    if (selection?.element === "media" && selection.id) {
      const item = layout.mediaFrames?.find((media) => media.id === selection.id);
      if (!item) return;
      const step = props.snapToGrid ? pixelGridSize : event.shiftKey ? 10 : 1;
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault(); event.stopPropagation();
        write({ ...layout, mediaFrames: layout.mediaFrames?.filter((media) => media.id !== item.id) }, "Delete media frame");
        select({ element: "slide", slideId });
      } else if (delta) {
        event.preventDefault(); event.stopPropagation();
        write({ ...layout, mediaFrames: layout.mediaFrames?.map((media) => media.id === item.id ? { ...media, x: media.x + delta[0]!, y: media.y + delta[1]! } : media) }, "Move media frame");
      }
      return;
    }
    if (selection?.element === "vector") {
      const vector = layout.vectors?.find((item) => item.id === selection.id);
      if (!vector) return;
      const step = props.snapToGrid ? pixelGridSize : event.shiftKey ? 10 : 1;
      const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault(); event.stopPropagation();
        write({ ...layout, vectors: layout.vectors?.filter((item) => item.id !== vector.id) }, "Delete element");
        select({ element: "slide", slideId });
      } else if (delta) {
        event.preventDefault(); event.stopPropagation();
        write({ ...layout, vectors: layout.vectors?.map((item) => item.id === vector.id ? { ...item, x: item.x + delta[0]!, y: item.y + delta[1]! } : item) }, "Move element");
      }
      return;
    }
    if (selection?.element !== "text") return;
    const box = layout.texts.find((item) => item.id === selection.id);
    if (!box) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      write(removeTextBox(layout, box.id), "Delete text");
      select(null);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      setEditingTextId(box.id);
      return;
    }
    const step = props.snapToGrid ? pixelGridSize : event.shiftKey ? 10 : 1;
    const nudge: Record<string, [number, number]> = {
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
    };
    const delta = nudge[event.key];
    if (delta) {
      event.preventDefault();
      write(updateTextBox(layout, box.id, { x: box.x + delta[0], y: box.y + delta[1] }), "Nudge text", `posta-nudge-${box.id}`);
    }
  };

  const selectedTextId = selection?.element === "text" ? selection.id : null;

  return (
    <div
      aria-label="Slide editor"
      className={styles.root}
      data-media-selected={selection?.element === "media" && !selection.id ? "" : undefined}
      data-slide-selected={props.selected ? "" : undefined}
      data-posta-editor=""
      onKeyDown={onKeyDown}
      onPointerCancel={onPointerUp}
      onPointerDown={onBackgroundDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      ref={rootRef}
      style={{ "--posta-ui": 100 / Math.max(1, props.zoom) } as CSSProperties}
      tabIndex={-1}
    >
      {(layout.mediaFrames ?? []).map((item) => <div key={item.id}
        className={styles.box} data-posta-media-frame={item.id} data-selected={selection?.element === "media" && selection.id === item.id ? "" : undefined}
        style={boxStyle(item, frame)}
        onPointerDown={(event) => {
          setEditingTextId(null);
          rootRef.current?.focus({ preventScroll: true });
          select({ element: "media", id: item.id, slideId });
          startDrag(event, { kind: "frame-move", frame: item });
        }}>
        {selection?.element === "media" && selection.id === item.id ? <div className={styles.handle} aria-label="Resize media frame"
          onPointerDown={(event) => startDrag(event, { kind: "frame-resize", frame: item })} /> : null}
      </div>)}
      {(layout.vectors ?? []).map((vector) => <div key={vector.id} className={styles.box}
        data-posta-vector={vector.id} data-selected={selection?.element === "vector" && selection.id === vector.id ? "" : undefined}
        style={boxStyle(vector, frame)}
        onPointerDown={(event) => { setEditingTextId(null); rootRef.current?.focus({ preventScroll: true }); select({ element: "vector", id: vector.id, slideId }); startDrag(event, { kind: "vector-move", vector }); }}
        onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        {selection?.element === "vector" && selection.id === vector.id ? <div className={styles.handle} aria-label="Resize element"
          onPointerDown={(event) => { event.stopPropagation(); startDrag(event, { kind: "vector-resize", vector }); }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} role="presentation" /> : null}
      </div>)}
      {layout.texts.map((box) => {
        const isSelected = box.id === selectedTextId;
        const isEditing = box.id === editingId;
        return (
          <div
            className={styles.box}
            data-editing={isEditing ? "" : undefined}
            data-selected={isSelected ? "" : undefined}
            data-text-box-id={box.id}
            key={box.id}
            onDoubleClick={(event) => {
              event.stopPropagation();
              setEditingTextId(box.id);
            }}
            onPointerCancel={onPointerUp}
            onPointerDown={(event) => onBoxDown(event, box)}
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
            {isSelected && !isEditing ? (
              <div
                aria-label="Resize text box"
                className={styles.handle}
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
      {props.logoFrame ? <div className={styles.box} data-posta-logo="" data-selected={selection?.element === "logo" ? "" : undefined}
        style={boxStyle(props.logoFrame, frame)}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          setEditingTextId(null); rootRef.current?.focus({ preventScroll: true });
          select({ element: "logo", slideId });
          startDrag(event, { kind: "logo-move", frame: props.logoFrame! });
        }}>
        {selection?.element === "logo" ? <div className={styles.handle} aria-label="Resize logo"
          onPointerDown={(event) => startDrag(event, { kind: "logo-resize", frame: props.logoFrame! })} /> : null}
      </div> : null}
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
