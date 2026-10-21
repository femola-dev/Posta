// The on-canvas editor for one slide: click to select the photo/video, a text
// box, a shape, a media frame or a logo; shift-click (or drag a box on empty
// space) to select several and move them together; Alt- or Cmd-click picks
// the element underneath; drag any side or corner to resize one (every kind
// shows a resize cursor on its edges); double-click a text
// box to type into it live. Dragging snaps to the slide and other elements
// with guides (snapping.ts; hold Cmd/Ctrl to drag freely). Keys: arrows nudge
// 1 px (Shift 10 px), Cmd+C/X/V copy, cut and paste, Cmd+D duplicates,
// Cmd+]/[ (Shift: to front/back) arrange, Cmd+A selects the slide's elements,
// Escape deselects, Tab walks the elements. Logos dragged from Insert > Brand
// and photos or videos dragged from the desktop drop here. Everything here is
// editor chrome laid over the canvas; exports never include it.

import { type CSSProperties, memo, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import type { ToolcraftCommand } from "@/toolcraft/runtime/state/types";

import type { MediaFrame, MediaItem } from "../posta/media-frame";
import { setEditingTextId } from "../posta/editor-ui";
import {
  arrangeLayers,
  copyElements,
  elementBelow,
  elementsInRect,
  isHidden,
  isLocked,
  orderedElements,
  pasteElements,
  proportionalSize,
  boundsOf,
  moveElements,
  resizeFromEdge,
  type FrameEdge,
  type LayerMove,
  type Rect,
  removeElements,
  sameRef,
  selectionFromRefs,
  selectionRefs,
  toggleInSelection,
} from "../posta/elements";
import { readSnapping, snapEdge, snapLines, snapMove, type SnapGuide, type SnapLines } from "../posta/snapping";
import { brandDefaults } from "../posta/slide-model";
import { setElementClip, takeElementClip } from "./element-clipboard";
import { requestInsertPopover } from "./insert-requests";
import { chooseMediaFile, isMediaFile, uploadMediaFiles } from "./MediaLibrary";
import { addTextBox } from "./TypographyControl";
import { cssFontFamily } from "../posta/font-library";
import {
  clamp,
  isTextColorRole,
  removeTextBox,
  textEffectDefaults,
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
import { logoDragType } from "./logo-placement";
import { fitTextDimensions, fitTextHeight } from "./text-fit";
import { writeSelection, writeSlideLayout } from "./layout-commands";
import styles from "./SlideEditor.module.css";

type Frame = Readonly<{ height: number; width: number }>;

export type SlideEditorProps = Readonly<{
  wholeSelected: boolean;
  onSelectSlide: (additive: boolean) => void;
  colors: Readonly<Record<TextColorRole, string>>;
  dispatch: React.Dispatch<ToolcraftCommand>;
  editingId: string | null;
  frame: Frame;
  // The whole layout map (every slide), read when writing this slide's layout.
  getLayoutValue: () => unknown;
  // Placed size of the photo/video in slide pixels, for dragging it.
  getMediaSize: () => Readonly<{ height: number; width: number }> | null;
  // Whether this slide holds a photo or video (clicking it selects the media).
  hasMedia: boolean;
  layout: SlideLayout;
  // A logo file dragged from Insert > Brand was dropped at this point (slide pixels).
  onDropLogo: (assetId: string, point: Readonly<{ x: number; y: number }>) => void;
  // This slide is the selected one (what export saves and the panel edits).
  selected: boolean;
  selection: Selection;
  slideId: string;
  // Canvas zoom in percent; keeps outlines and handles the same size on screen.
  zoom: number;
  // Families this slide's text uses that can't be drawn: their boxes get a badge.
  missingFonts?: readonly string[];
}>;

type Drag =
  | Readonly<{ kind: "logo-move" | "logo-resize"; logo: LogoItem }>
  | Readonly<{ kind: "frame-move" | "frame-resize"; frame: MediaItem }>
  | Readonly<{ kind: "media"; origin: { x: number; y: number } }>
  | Readonly<{ box: TextBox; kind: "move" | "resize" }>
  // A text box's side or corner, dragged from its edge zone.
  | Readonly<{ box: TextBox; edge: FrameEdge; kind: "text-edge" }>
  | Readonly<{ kind: "vector-move" | "vector-resize"; vector: VectorElement }>
  // A shape, icon, media frame or logo's side or corner, dragged from its edge zone.
  | Readonly<{ edge: FrameEdge; kind: "element-edge"; ref: ElementRef; start: Rect }>
  // Several selected elements moving together, from where they started.
  | Readonly<{ kind: "group"; layout: SlideLayout; refs: readonly ElementRef[] }>
  // A selection box dragged on empty slide space (Shift adds to `base`).
  | Readonly<{ base: readonly ElementRef[]; kind: "marquee"; origin: Readonly<{ x: number; y: number }> }>;

// Snapping reaches this far on screen, in CSS pixels.
const snapReach = 6;

/** Which elements a drag moves (for snapping, they don't snap to themselves). */
function movingRefs(drag: Drag): ElementRef[] {
  switch (drag.kind) {
    case "group": return [...drag.refs];
    case "logo-move": case "logo-resize": return [{ element: "logo", id: drag.logo.id }];
    case "frame-move": case "frame-resize": return [{ element: "media", id: drag.frame.id }];
    case "vector-move": case "vector-resize": return [{ element: "vector", id: drag.vector.id }];
    case "move": case "resize": case "text-edge": return [{ element: "text", id: drag.box.id }];
    case "element-edge": return [drag.ref];
    default: return [];
  }
}

const arrangeLabels: Readonly<Record<LayerMove, string>> = {
  back: "Send to back",
  backward: "Send backward",
  forward: "Bring forward",
  front: "Bring to front",
};

/** "Text: Hello", "Shape: Rectangle": an element's accessible name. */
function elementName(layout: SlideLayout, ref: ElementRef): string {
  if (ref.element === "text") {
    const text = layout.texts.find((box) => box.id === ref.id)?.text.trim().split("\n")[0] ?? "";
    return `Text: ${text.length > 30 ? `${text.slice(0, 30)}…` : text || "empty"}`;
  }
  if (ref.element === "vector") {
    const vector = layout.vectors?.find((item) => item.id === ref.id);
    const name = vector ? (vector.kind === "icon" ? vector.shape.split(":").pop()! : vector.shape).replace(/[-_]+/gu, " ") : "";
    return `${vector?.kind === "icon" ? "Icon" : "Shape"}: ${name}`;
  }
  return ref.element === "media" ? "Media frame" : "Logo";
}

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

// Edge zones on every element: hover for a resize cursor, drag to resize from
// that side or corner. On a text box, double-click one to make the box hug
// its text (sides and corners: auto width; top and bottom: auto height),
// like Figma.
const textEdges: readonly FrameEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** A corner drag with Shift: the larger change wins and the other side follows, anchored at the opposite corner. */
function keepAspect(start: Rect, free: Rect, edge: FrameEdge): Rect {
  const scale = Math.max(free.width / start.width, free.height / start.height);
  const width = Math.max(16, start.width * scale);
  const height = Math.max(16, start.height * scale);
  return {
    height,
    width,
    x: edge.includes("w") ? start.x + start.width - width : start.x,
    y: edge.includes("n") ? start.y + start.height - height : start.y,
  };
}

/**
 * A logo resized from an edge keeps its proportions: a top or bottom edge
 * drives the width, every other edge the height, and the side opposite the
 * dragged one stays put.
 */
function keepProportions(start: Rect, next: Rect, edge: FrameEdge): Rect {
  const ratio = start.width / start.height;
  if (edge === "n" || edge === "s") {
    const width = Math.max(16, next.height * ratio);
    return { ...next, width, x: start.x + (start.width - width) / 2 };
  }
  const height = Math.max(16, next.width / ratio);
  const y = edge.includes("n") ? start.y + start.height - height : edge === "e" || edge === "w" ? start.y + (start.height - height) / 2 : start.y;
  return { ...next, height, y };
}
const edgeNames: Readonly<Record<FrameEdge, string>> = {
  e: "right", n: "top", ne: "top-right", nw: "top-left", s: "bottom", se: "bottom-right", sw: "bottom-left", w: "left",
};

/** The eight edge zones of a shape, icon, media frame or logo. */
function EdgeZones({ name, onStart }: Readonly<{ name: string; onStart: (event: ReactPointerEvent<HTMLElement>, edge: FrameEdge) => void }>) {
  return textEdges.map((edge) => (
    <div
      aria-label={`Resize ${name} from the ${edgeNames[edge]}`}
      className={styles.edge}
      data-edge={edge}
      key={edge}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        onStart(event, edge);
      }}
      role="presentation"
    />
  ));
}

type PointerSnapshot = Readonly<{ clientX: number; clientY: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }>;

// Whether Shift is held, shared by every slide editor: one set of window
// listeners for the page (attached when the first editor mounts), instead of
// four per slide, and a Shift press re-renders only the rulers.
let shiftDown = false;
const shiftListeners = new Set<() => void>();
const setShiftDown = (next: boolean) => {
  if (shiftDown === next) return;
  shiftDown = next;
  for (const listener of shiftListeners) listener();
};
const onShiftKeyDown = (event: KeyboardEvent) => { if (event.key === "Shift") setShiftDown(true); };
const onShiftKeyUp = (event: KeyboardEvent) => { if (event.key === "Shift") setShiftDown(false); };
const onShiftBlur = () => setShiftDown(false);

let watchingShift = false;
function watchShift(): void {
  if (watchingShift) return;
  watchingShift = true;
  window.addEventListener("keydown", onShiftKeyDown);
  window.addEventListener("keyup", onShiftKeyUp);
  window.addEventListener("blur", onShiftBlur);
}

function subscribeShift(listener: () => void): () => void {
  shiftListeners.add(listener);
  return () => shiftListeners.delete(listener);
}

/** Spacing rulers while Shift is held; only this re-renders when Shift changes. */
function ShiftSpacingRulers(props: Readonly<{ layout: SlideLayout; refs: readonly ElementRef[]; frame: Frame; zoom: number }>) {
  const held = useSyncExternalStore(subscribeShift, () => shiftDown, () => false);
  return held ? <SpacingRulers {...props} /> : null;
}

// Memoized so the playhead and edits on other slides don't re-render it.
export const SlideEditor = memo(function SlideEditor(props: SlideEditorProps) {
  const { dispatch, editingId, frame, layout, selection, slideId } = props;
  const store = useToolcraftStore();
  const snapping = useToolcraftSelector((state) => readSnapping(state.values));
  const [guides, setGuides] = useState<readonly SnapGuide[]>([]);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  // Pointer presses focus the element too; only keyboard focus (Tab) selects.
  const lastPointerDown = useRef(0);
  const [menu, setMenu] = useState<{ref: ElementRef; x: number; y: number} | null>(null);
  // The arrange menu closes on Escape, a click elsewhere or leaving the window;
  // its listeners exist only while it is open.
  useEffect(watchShift, []);
  const menuOpen = menu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenu(null);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", key); window.addEventListener("blur", close); window.addEventListener("pointerdown", close);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("blur", close); window.removeEventListener("pointerdown", close); };
  }, [menuOpen]);
  const order = orderedElements(layout);
  const layerStyle = (box: MediaFrame, ref: ElementRef) => ({ ...boxStyle(box, frame), zIndex: order.findIndex(item => sameRef(item, ref)) + 1 });
  // Hidden and locked layers can't be picked on the canvas (Layers in Selection still reaches them).
  const pickable = (ref: ElementRef) => !isHidden(layout, ref) && !isLocked(layout, ref);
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
    // What the dragged element snaps to; null with snapping off.
    lines: SnapLines | null;
  } | null>(null);
  // Pointer moves are applied once per animation frame: the latest one wins.
  const pendingMove = useRef<(() => void) | null>(null);
  const moveFrame = useRef(0);
  const flushMove = () => {
    cancelAnimationFrame(moveFrame.current);
    moveFrame.current = 0;
    const move = pendingMove.current;
    pendingMove.current = null;
    move?.();
  };
  useEffect(() => () => cancelAnimationFrame(moveFrame.current), []);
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
    writeSlideLayout(current.dispatch, current.getLayoutValue(), current.slideId, next, { historyGroup, label });
  };

  /** A pointer position in slide pixels. */
  const toSlide = (event: Readonly<{ clientX: number; clientY: number }>) => {
    const rect = rootRef.current?.getBoundingClientRect();
    const scale = rect && rect.width > 0 ? frame.width / rect.width : 1;
    return { x: (event.clientX - (rect?.left ?? 0)) * scale, y: (event.clientY - (rect?.top ?? 0)) * scale };
  };

  /** Resizes one element from an edge zone, selecting it alone first. */
  const edgeDrag = (ref: ElementRef, start: Rect) => (event: ReactPointerEvent<HTMLElement>, edge: FrameEdge) => {
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    if (!isSelected(ref) || !single) select(selectionFromRefs(slideId, [ref]));
    startDrag(event, { edge, kind: "element-edge", ref, start });
  };

  const startDrag = (event: ReactPointerEvent<HTMLElement>, drag: Drag) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureCounter += 1;
    const moving = movingRefs(drag);
    dragRef.current = {
      drag,
      group: `posta-drag-${gestureCounter}`,
      lines: snapping && moving.length ? snapLines(latest.current.layout, moving, frame, brandDefaults.margin) : null,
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
    // A snapshot: the React event isn't safe to read on the next frame.
    const pointer: PointerSnapshot = { clientX: event.clientX, clientY: event.clientY, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey };
    pendingMove.current = () => applyMove(state, dxScreen, dyScreen, pointer);
    if (!moveFrame.current) moveFrame.current = requestAnimationFrame(flushMove);
  };

  const applyMove = (state: NonNullable<typeof dragRef.current>, dxScreen: number, dyScreen: number, pointer: PointerSnapshot) => {
    const dx = dxScreen * state.scale;
    const dy = dyScreen * state.scale;
    const current = latest.current;
    const { drag } = state;
    // Snapping: off with Cmd/Ctrl held, or in Slides settings.
    const lines = state.lines && !(pointer.metaKey || pointer.ctrlKey) ? state.lines : null;
    const reach = snapReach * state.scale;
    /** Where a moved frame lands: rounded, then snapped with guides. */
    const place = (start: Rect): { x: number; y: number } => {
      const moved = { ...start, x: Math.round(start.x + dx), y: Math.round(start.y + dy) };
      if (!lines) { setGuides([]); return { x: moved.x, y: moved.y }; }
      const hit = snapMove(moved, lines, reach);
      setGuides(hit.guides);
      return { x: moved.x + hit.dx, y: moved.y + hit.dy };
    };
    /** A resized frame with its moving edges snapped. */
    const sized = (next: Rect, edge: FrameEdge): Rect => {
      if (!lines) { setGuides([]); return next; }
      let { height, width, x, y } = next;
      const found: SnapGuide[] = [];
      const edgeSnap = (value: number, axis: "x" | "y") => {
        const hit = snapEdge(value, axis, lines, reach);
        if (hit.guide) found.push(hit.guide);
        return hit.value;
      };
      if (edge.includes("e")) width = Math.max(16, edgeSnap(x + width, "x") - x);
      if (edge.includes("w")) { const right = x + width; x = Math.min(right - 16, edgeSnap(x, "x")); width = right - x; }
      if (edge.includes("s")) height = Math.max(16, edgeSnap(y + height, "y") - y);
      if (edge.includes("n")) { const bottom = y + height; y = Math.min(bottom - 16, edgeSnap(y, "y")); height = bottom - y; }
      setGuides(found);
      return { height, width, x, y };
    };
    if (drag.kind === "marquee") {
      const point = toSlide(pointer);
      setMarquee({
        height: Math.abs(point.y - drag.origin.y),
        width: Math.abs(point.x - drag.origin.x),
        x: Math.min(point.x, drag.origin.x),
        y: Math.min(point.y, drag.origin.y),
      });
      return;
    }
    if (drag.kind === "group") {
      // The group's box snaps; everything keeps its spacing.
      const start = boundsOf(drag.layout, drag.refs);
      const at = start ? place(start) : null;
      write(moveElements(drag.layout, drag.refs, at && start ? at.x - start.x : Math.round(dx), at && start ? at.y - start.y : Math.round(dy)), "Move elements", state.group);
      return;
    }
    if (drag.kind === "logo-move" || drag.kind === "logo-resize") {
      let next: LogoItem;
      if (drag.kind === "logo-move") next = { ...drag.logo, ...place(drag.logo) };
      else {
        // Proportions stay locked: the right edge snaps, the height follows.
        const width = sized({ ...drag.logo, width: Math.max(16, Math.round(drag.logo.width + dx)) }, "e").width;
        next = { ...drag.logo, width, height: width * drag.logo.height / drag.logo.width };
      }
      write({ ...current.layout, logos: current.layout.logos?.map((item) => item.id === next.id ? next : item) }, drag.kind === "logo-move" ? "Move logo" : "Resize logo", state.group);
      return;
    }
    if (drag.kind === "frame-move" || drag.kind === "frame-resize") {
      const resized = { ...drag.frame, width: Math.max(16, Math.round(drag.frame.width + dx)), height: Math.max(16, Math.round(drag.frame.height + dy)) };
      const next = drag.kind === "frame-move"
        ? { ...drag.frame, ...place(drag.frame) }
        : pointer.shiftKey ? { ...drag.frame, ...proportionalSize(drag.frame, dx, dy) } : { ...drag.frame, ...sized(resized, "se") };
      write({ ...current.layout, mediaFrames: current.layout.mediaFrames?.map((item) => item.id === next.id ? next : item) }, drag.kind === "frame-move" ? "Move media frame" : "Resize media frame", state.group);
      return;
    }
    if (drag.kind === "media") {
      const media = current.getMediaSize();
      if (!media) return;
      // x = slack * (1 + p), so a drag of dx changes p by dx / slack.
      const slackX = (frame.width - media.width) / 2;
      const slackY = (frame.height - media.height) / 2;
      const shift = (origin: number, delta: number, slack: number) => Math.abs(slack) <= 0.5 ? origin : clamp(origin + delta / slack, -1, 1);
      write({ ...current.layout, media: { x: shift(drag.origin.x, dx, slackX), y: shift(drag.origin.y, dy, slackY) } }, "Move media", state.group);
      return;
    }
    if (drag.kind === "vector-move" || drag.kind === "vector-resize") {
      const next = drag.kind === "vector-move"
        ? { ...drag.vector, ...place(drag.vector) }
        : { ...drag.vector, ...sized({ ...drag.vector, width: Math.max(16, Math.round(drag.vector.width + dx)), height: Math.max(16, Math.round(drag.vector.height + dy)) }, "se") };
      write({ ...current.layout, vectors: (current.layout.vectors ?? []).map((item) => item.id === next.id ? next : item) }, drag.kind === "vector-move" ? "Move element" : "Resize element", state.group);
      return;
    }
    if (drag.kind === "element-edge") {
      const ref = drag.ref;
      // Shift on a corner keeps a shape's or frame's proportions too.
      const free = resizeFromEdge(drag.start, drag.edge, dx, dy);
      const raw = pointer.shiftKey && drag.edge.length === 2 && ref.element !== "logo" ? keepAspect(drag.start, free, drag.edge) : sized(free, drag.edge);
      const next = ref.element === "logo" ? keepProportions(drag.start, raw, drag.edge) : raw;
      const replace = <T extends { id: string }>(items: readonly T[] | undefined) => items?.map((item) => item.id === ref.id ? { ...item, ...next } : item);
      const label = ref.element === "logo" ? "Resize logo" : ref.element === "media" ? "Resize media frame" : "Resize element";
      const layout = current.layout;
      write(
        ref.element === "logo" ? { ...layout, logos: replace(layout.logos) }
          : ref.element === "media" ? { ...layout, mediaFrames: replace(layout.mediaFrames) }
            : { ...layout, vectors: replace(layout.vectors) },
        label,
        state.group,
      );
      return;
    }
    if (drag.kind === "text-edge") {
      const next = sized(resizeFromEdge(drag.box, drag.edge, dx, dy), drag.edge);
      write(updateTextBox(current.layout, drag.box.id, next), "Resize text", state.group);
      return;
    }
    if (!("box" in drag)) return;
    const patch =
      drag.kind === "move"
        ? place(drag.box)
        : sized({ ...drag.box, height: Math.max(16, Math.round(drag.box.height + dy)), width: Math.max(16, Math.round(drag.box.width + dx)) }, "se");
    write(updateTextBox(current.layout, drag.box.id, patch), drag.kind === "move" ? "Move text" : "Resize text", state.group);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    // The last move lands before the gesture ends.
    flushMove();
    dragRef.current = null;
    setGuides([]);
    const { drag } = state;
    if (drag.kind === "marquee") {
      setMarquee(null);
      if (state.moved) {
        const point = toSlide(event);
        const box = { height: Math.abs(point.y - drag.origin.y), width: Math.abs(point.x - drag.origin.x), x: Math.min(point.x, drag.origin.x), y: Math.min(point.y, drag.origin.y) };
        const picked = elementsInRect(latest.current.layout, box);
        const refsNext = [...drag.base, ...picked.filter((ref) => !drag.base.some((item) => sameRef(item, ref)))];
        select(selectionFromRefs(slideId, refsNext));
      }
    }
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
    // Alt- or Cmd-click: the element underneath (again: the one under that).
    if ((event.altKey || event.metaKey || event.ctrlKey) && !event.shiftKey) {
      const below = elementBelow(current.layout, toSlide(event), selectionRefs(current.selection));
      const belowDrag = below ? dragFor(below) : null;
      if (below && belowDrag) {
        select(selectionFromRefs(slideId, [below]));
        startDrag(event, belowDrag);
        return;
      }
    }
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

  const dragFor = (ref: ElementRef): Drag | null => {
    const current = latest.current.layout;
    switch (ref.element) {
      case "text": { const box = current.texts.find((item) => item.id === ref.id); return box ? { box, kind: "move" } : null; }
      case "vector": { const vector = current.vectors?.find((item) => item.id === ref.id); return vector ? { kind: "vector-move", vector } : null; }
      case "media": { const item = current.mediaFrames?.find((entry) => entry.id === ref.id); return item ? { frame: item, kind: "frame-move" } : null; }
      case "logo": { const logo = current.logos?.find((item) => item.id === ref.id); return logo ? { kind: "logo-move", logo } : null; }
    }
  };

  const onBackgroundDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    setEditingTextId(null);
    rootRef.current?.focus({ preventScroll: true });
    // Shift-dragging empty slide space adds a box's elements to the selection.
    if (event.shiftKey && refs.length > 0) {
      startDrag(event, { base: refs, kind: "marquee", origin: toSlide(event) });
      return;
    }
    if (!props.hasMedia) {
      // A plain click makes this the working slide; Shift/Cmd-click adds it
      // to the whole-slide selection (like its label). Dragging draws a
      // selection box.
      if (event.shiftKey || event.metaKey || event.ctrlKey) props.onSelectSlide(true);
      else select({ element: "slide", slideId });
      startDrag(event, { base: [], kind: "marquee", origin: toSlide(event) });
      return;
    }
    select({ element: "media", slideId });
    startDrag(event, { kind: "media", origin: layout.media });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingId) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const handled = () => { event.preventDefault(); event.stopPropagation(); };
    if (mod && key === "a" && !event.shiftKey) {
      // The elements on this slide; an empty slide leaves Cmd+A to the canvas (every slide).
      const all = order.filter(pickable);
      if (all.length) { handled(); select(selectionFromRefs(slideId, all)); }
      return;
    }
    if (mod && key === "v" && !event.shiftKey) {
      const clip = takeElementClip(slideId);
      if (!clip) return;
      handled();
      const pasted = pasteElements(layout, clip.data, { x: clip.offset, y: clip.offset });
      write(pasted.layout, pasted.refs.length > 1 ? "Paste elements" : "Paste element");
      select(selectionFromRefs(slideId, pasted.refs));
      return;
    }
    if (event.key === "Escape") {
      if (refs.length) { handled(); select({ element: "slide", slideId }); }
      return;
    }
    if (refs.length === 0) return;
    if (mod && (key === "c" || key === "x")) {
      handled();
      setElementClip(copyElements(layout, refs), slideId);
      if (key === "x") {
        write(removeElements(layout, refs), refs.length > 1 ? "Cut elements" : "Cut element");
        select({ element: "slide", slideId });
      }
      return;
    }
    if (mod && key === "d") {
      handled();
      const copied = pasteElements(layout, copyElements(layout, refs), { x: 24, y: 24 });
      write(copied.layout, refs.length > 1 ? "Duplicate elements" : "Duplicate element");
      select(selectionFromRefs(slideId, copied.refs));
      return;
    }
    if (mod && (event.code === "BracketRight" || event.code === "BracketLeft")) {
      handled();
      const move: LayerMove = event.code === "BracketRight" ? (event.shiftKey ? "front" : "forward") : (event.shiftKey ? "back" : "backward");
      write(arrangeLayers(layout, refs, move), arrangeLabels[move]);
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      handled();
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
    if (!direction || mod || event.altKey) return;
    handled();
    // 1 px, 10 px with Shift, whatever the workspace background.
    const step = event.shiftKey ? 10 : 1;
    // Consecutive nudges of the same selection undo as one step.
    const group = `posta-nudge-${slideId}-${refs.map((ref) => ref.id).join(",")}`;
    write(moveElements(layout, refs, direction[0] * step, direction[1] * step), refs.length > 1 ? "Nudge elements" : "Nudge element", group);
  };

  /** Tab onto an element selects it, so the keys above work on it. */
  const focusProps = (ref: ElementRef) => ({
    "aria-label": elementName(layout, ref),
    "aria-pressed": isSelected(ref),
    onFocus: () => {
      if (performance.now() - lastPointerDown.current < 600 || isSelected(ref)) return;
      select(selectionFromRefs(slideId, [ref]));
    },
    role: "button",
    tabIndex: 0,
  });

  // Drop a logo file dragged from Insert > Brand, or photos and videos from the desktop.
  const acceptsLogo = (event: React.DragEvent) => event.dataTransfer.types.includes(logoDragType);
  const acceptsFiles = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");
  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!acceptsLogo(event) && acceptsFiles(event)) {
      const files = [...event.dataTransfer.files].filter(isMediaFile);
      event.preventDefault();
      if (files.length) {
        select({ element: "slide", slideId });
        uploadMediaFiles(files, slideId, toSlide(event));
      }
      return;
    }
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
      data-slide-selected={props.wholeSelected ? "" : undefined}
      data-posta-editor=""
      onDragOver={(event) => {
        if (!acceptsLogo(event) && !acceptsFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onPointerDownCapture={() => { lastPointerDown.current = performance.now(); }}
      onContextMenu={event => {
        const node = (event.target as HTMLElement).closest<HTMLElement>("[data-text-box-id], [data-posta-vector], [data-posta-media-frame], [data-posta-logo]");
        if (!node) return;
        event.preventDefault(); event.stopPropagation();
        const ref: ElementRef = node.dataset.textBoxId ? {element: "text", id: node.dataset.textBoxId} : node.dataset.postaVector ? {element: "vector", id: node.dataset.postaVector} : node.dataset.postaLogo ? {element: "logo", id: node.dataset.postaLogo} : {element: "media", id: node.dataset.postaMediaFrame!};
        select(selectionFromRefs(slideId, [ref]));
        const rect = rootRef.current!.getBoundingClientRect();
        setMenu({ref, x: clamp((event.clientX - rect.left) * screenScale(), 0, Math.max(0, frame.width - 180 * screenScale())), y: clamp((event.clientY - rect.top) * screenScale(), 0, Math.max(0, frame.height - 90 * screenScale()))});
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
        if (!pickable(ref)) return isSelected(ref) ? <div aria-hidden className={styles.box} data-locked="" data-selected="" key={item.id} style={layerStyle(item, ref)} /> : null;
        return <div key={item.id} {...focusProps(ref)}
          className={styles.box} data-posta-media-frame={item.id} data-selected={isSelected(ref) ? "" : undefined}
          style={layerStyle(item, ref)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "frame-move", frame: item })}>
          <EdgeZones name="media frame" onStart={edgeDrag(ref, item)} />
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize media frame"
            onPointerDown={(event) => startDrag(event, { kind: "frame-resize", frame: item })} /> : null}
        </div>;
      })}
      {(layout.vectors ?? []).map((vector) => {
        const ref = { element: "vector", id: vector.id } as const;
        if (!pickable(ref)) return isSelected(ref) ? <div aria-hidden className={styles.box} data-locked="" data-selected="" key={vector.id} style={layerStyle(vector, ref)} /> : null;
        return <div key={vector.id} className={styles.box} {...focusProps(ref)}
          data-posta-vector={vector.id} data-selected={isSelected(ref) ? "" : undefined}
          style={layerStyle(vector, ref)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "vector-move", vector })}
          onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <EdgeZones name="element" onStart={edgeDrag(ref, vector)} />
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize element"
            onPointerDown={(event) => { event.stopPropagation(); startDrag(event, { kind: "vector-resize", vector }); }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} role="presentation" /> : null}
        </div>;
      })}
      {layout.texts.map((box) => {
        const ref = { element: "text", id: box.id } as const;
        const boxSelected = isSelected(ref);
        const isEditing = box.id === editingId;
        if (!pickable(ref) && !isEditing) return boxSelected ? <div aria-hidden className={styles.box} data-locked="" data-selected="" key={box.id} style={layerStyle(box, ref)} /> : null;
        return (
          <div
            {...(isEditing ? {} : focusProps(ref))}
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
            style={{ ...layerStyle(box, ref), ...(isEditing ? {opacity: layout.opacity?.[`text:${box.id}`] ?? 1} : {}) }}
          >
            {!isEditing && box.family && props.missingFonts?.includes(box.family) ? (
              <span className={styles.fontBadge} data-posta-missing-font-box="" title={`"${box.family}" can't be drawn here: pick another font or upload it in Insert > Brand.`}>⚠</span>
            ) : null}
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
        if (!pickable(ref)) return isSelected(ref) ? <div aria-hidden className={styles.box} data-locked="" data-selected="" key={logo.id} style={layerStyle(logo, ref)} /> : null;
        return <div className={styles.box} {...focusProps(ref)} data-posta-logo={logo.id} data-selected={isSelected(ref) ? "" : undefined} key={logo.id}
          style={layerStyle(logo, ref)}
          onPointerDown={(event) => onElementDown(event, ref, { kind: "logo-move", logo })}>
          <EdgeZones name="logo" onStart={edgeDrag(ref, logo)} />
          {single && isSelected(ref) ? <div className={styles.handle} aria-label="Resize logo"
            onPointerDown={(event) => startDrag(event, { kind: "logo-resize", logo })} /> : null}
        </div>;
      })}
      {refs.length > 0 && !editingId ? <ShiftSpacingRulers layout={layout} refs={refs} frame={frame} zoom={props.zoom} /> : null}
      {menu ? <div className={styles.contextMenu} role="menu" aria-label="Arrange element"
        style={{left: menu.x, top: menu.y}} onPointerDown={event => event.stopPropagation()}>
        {(["front", "forward", "backward", "back"] as const).map(move => {
          const at = order.findIndex(item => sameRef(item, menu.ref));
          const blocked = move === "front" || move === "forward" ? at === order.length - 1 : at === 0;
          return <button type="button" role="menuitem" key={move} disabled={blocked}
            onClick={() => { write(arrangeLayers(layout, [menu.ref], move), arrangeLabels[move]); setMenu(null); rootRef.current?.focus(); }}>
            {arrangeLabels[move]}
          </button>;
        })}
        <button type="button" role="menuitem" onClick={() => {
          const copied = pasteElements(layout, copyElements(layout, [menu.ref]), { x: 24, y: 24 });
          write(copied.layout, "Duplicate element"); select(selectionFromRefs(slideId, copied.refs)); setMenu(null); rootRef.current?.focus();
        }}>Duplicate</button>
        <button type="button" role="menuitem" onClick={() => {
          write(removeElements(layout, [menu.ref]), "Delete element"); select({ element: "slide", slideId }); setMenu(null); rootRef.current?.focus();
        }}>Delete</button>
      </div> : null}
      {guides.length ? <svg aria-hidden className={styles.guides} data-posta-snap-guides="" viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="none">
        {guides.map((guide, index) => guide.axis === "x"
          ? <line key={index} x1={guide.at} x2={guide.at} y1={0} y2={frame.height} data-axis="x" />
          : <line key={index} x1={0} x2={frame.width} y1={guide.at} y2={guide.at} data-axis="y" />)}
      </svg> : null}
      {marquee ? <div aria-hidden className={styles.marquee} data-posta-marquee="" style={boxStyle(marquee, frame)} /> : null}
      {props.selected && !props.hasMedia && order.length === 0 && !editingId ? (
        <div className={styles.emptyCard} data-posta-empty-slide="" onPointerDown={(event) => event.stopPropagation()}>
          <p>This slide is empty.</p>
          <div>
            <button onClick={() => addTextBox(dispatch, store.getState())} type="button">Add text</button>
            <button onClick={() => chooseMediaFile()} type="button">Add photo or video</button>
            <button onClick={() => requestInsertPopover("brand")} type="button">Upload your logo &amp; fonts</button>
          </div>
          <p>Or drop photos and videos here.</p>
        </div>
      ) : null}
      {multiBounds ? <div aria-hidden className={styles.groupBox} data-posta-group="" style={boxStyle(multiBounds, frame)} /> : null}
    </div>
  );
});

function SpacingRulers({layout, refs, frame, zoom}: {layout: SlideLayout; refs: readonly ElementRef[]; frame: Frame; zoom: number}) {
  const box = boundsOf(layout, refs);
  if (!box) return null;
  let left = 0, top = 0, right = frame.width, bottom = frame.height;
  for (const ref of orderedElements(layout).filter(item => !refs.some(selected => sameRef(item, selected)))) {
    const other = boundsOf(layout, [ref]);
    if (!other) continue;
    if (other.y < box.y + box.height && other.y + other.height > box.y) {
      if (other.x + other.width <= box.x) left = Math.max(left, other.x + other.width);
      if (other.x >= box.x + box.width) right = Math.min(right, other.x);
    }
    if (other.x < box.x + box.width && other.x + other.width > box.x) {
      if (other.y + other.height <= box.y) top = Math.max(top, other.y + other.height);
      if (other.y >= box.y + box.height) bottom = Math.min(bottom, other.y);
    }
  }
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const lines = [[left, cy, box.x, cy], [box.x + box.width, cy, right, cy], [cx, top, cx, box.y], [cx, box.y + box.height, cx, bottom]];
  const scale = 100 / Math.max(1, zoom);
  return <svg className={styles.spacing} viewBox={`0 0 ${frame.width} ${frame.height}`} data-posta-spacing="" aria-label="Element spacing">
    {lines.map(([x1, y1, x2, y2], index) => <g key={index}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ff5277" strokeWidth={scale} />
      <text x={(x1! + x2!) / 2} y={(y1! + y2!) / 2 - 5 * scale} textAnchor="middle" fontSize={11 * scale} fill="#ff5277" stroke="#111" strokeWidth={3 * scale} paintOrder="stroke">{Math.round(Math.hypot(x2! - x1!, y2! - y1!))} px</text>
    </g>)}
  </svg>;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when editing starts.
  }, []);

  useEffect(
    () => () => {
      if (!doneRef.current && ref.current) onDone(ref.current.innerText, groupRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on unmount only; refs hold the latest values.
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
        spellCheck
        style={{
          color,
          // Shadow and outline show while typing, like on the slide.
          ...(box.effect === "shadow" ? { textShadow: `0 ${box.fontSize * 0.06 * cssScale}px ${box.fontSize * 0.15 * cssScale}px ${box.effectColor ?? textEffectDefaults.shadow}` } : {}),
          ...(box.effect === "outline" ? { WebkitTextStroke: `${box.fontSize * 0.08 * cssScale}px ${box.effectColor ?? textEffectDefaults.outline}`, paintOrder: "stroke fill" } : {}),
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
