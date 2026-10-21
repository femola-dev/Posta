// Elements on a slide (text boxes, shapes and icons, media frames, logos)
// treated alike: find their frames, move, resize or delete one or several at
// once. The canvas editor and every Selection control use these, so a
// shift-click multi-selection behaves the same everywhere.

import type { MediaFrame } from "./media-frame";
import type { ElementRef, Selection, SlideLayout } from "./layout";

export type Rect = MediaFrame;

export const sameRef = (a: ElementRef, b: ElementRef): boolean => a.element === b.element && a.id === b.id;

/** The elements a selection covers (none for a slide or a full-slide photo/video). */
export function selectionRefs(selection: Selection): ElementRef[] {
  if (!selection) return [];
  switch (selection.element) {
    case "multi": return [...selection.items];
    case "text": case "vector": case "logo": return [{ element: selection.element, id: selection.id }];
    case "media": return selection.id ? [{ element: "media", id: selection.id }] : [];
    default: return [];
  }
}

/** None selects the slide, one a plain selection, more a multi-selection. */
export function selectionFromRefs(slideId: string, refs: readonly ElementRef[]): Selection {
  if (refs.length === 0) return { element: "slide", slideId };
  if (refs.length === 1) return { ...refs[0]!, slideId } as Selection;
  return { element: "multi", items: refs, slideId };
}

/** Shift-click: adds the element to the selection, or takes it out again. */
export function toggleInSelection(selection: Selection, ref: ElementRef, slideId: string): Selection {
  const refs = selection?.slideId === slideId ? selectionRefs(selection) : [];
  const next = refs.some((item) => sameRef(item, ref)) ? refs.filter((item) => !sameRef(item, ref)) : [...refs, ref];
  return selectionFromRefs(slideId, next);
}

export function elementRect(layout: SlideLayout, ref: ElementRef): Rect | null {
  const found =
    ref.element === "text" ? layout.texts.find((item) => item.id === ref.id)
      : ref.element === "vector" ? layout.vectors?.find((item) => item.id === ref.id)
        : ref.element === "media" ? layout.mediaFrames?.find((item) => item.id === ref.id)
          : layout.logos?.find((item) => item.id === ref.id);
  return found ? { height: found.height, width: found.width, x: found.x, y: found.y } : null;
}

/** The box around every listed element, or null when none exists. */
export function boundsOf(layout: SlideLayout, refs: readonly ElementRef[]): Rect | null {
  const rects = refs.map((ref) => elementRect(layout, ref)).filter((rect): rect is Rect => rect !== null);
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { height: bottom - top, width: right - left, x: left, y: top };
}

/** Rewrites the frames of the listed elements; `next` gets each one's current frame. */
export function mapElementRects(
  layout: SlideLayout,
  refs: readonly ElementRef[],
  next: (rect: Rect, ref: ElementRef) => Rect,
): SlideLayout {
  const wanted = (element: ElementRef["element"], id: string) => refs.some((ref) => ref.element === element && ref.id === id);
  const apply = <T extends Rect & { id: string }>(element: ElementRef["element"], item: T): T =>
    wanted(element, item.id) ? { ...item, ...next({ height: item.height, width: item.width, x: item.x, y: item.y }, { element, id: item.id }) } : item;
  return {
    ...layout,
    texts: layout.texts.map((item) => apply("text", item)),
    ...(layout.vectors ? { vectors: layout.vectors.map((item) => apply("vector", item)) } : {}),
    ...(layout.mediaFrames ? { mediaFrames: layout.mediaFrames.map((item) => apply("media", item)) } : {}),
    ...(layout.logos ? { logos: layout.logos.map((item) => apply("logo", item)) } : {}),
  };
}

export function moveElements(layout: SlideLayout, refs: readonly ElementRef[], dx: number, dy: number): SlideLayout {
  return mapElementRects(layout, refs, (rect) => ({ ...rect, x: rect.x + dx, y: rect.y + dy }));
}

/**
 * Fits the group's box `from` onto `to`: positions keep their place inside the
 * group and every size scales with it (16px minimum).
 */
export function scaleElements(layout: SlideLayout, refs: readonly ElementRef[], from: Rect, to: Rect): SlideLayout {
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  return mapElementRects(layout, refs, (rect) => ({
    height: Math.max(16, rect.height * sy),
    width: Math.max(16, rect.width * sx),
    x: to.x + (rect.x - from.x) * sx,
    y: to.y + (rect.y - from.y) * sy,
  }));
}

export function removeElements(layout: SlideLayout, refs: readonly ElementRef[]): SlideLayout {
  const keep = (element: ElementRef["element"]) => (item: { id: string }) => !refs.some((ref) => ref.element === element && ref.id === item.id);
  return {
    ...layout,
    texts: layout.texts.filter(keep("text")),
    ...(layout.vectors ? { vectors: layout.vectors.filter(keep("vector")) } : {}),
    ...(layout.mediaFrames ? { mediaFrames: layout.mediaFrames.filter(keep("media")) } : {}),
    ...(layout.logos ? { logos: layout.logos.filter(keep("logo")) } : {}),
  };
}

const kindNames: Readonly<Record<ElementRef["element"], [string, string]>> = {
  logo: ["logo", "logos"],
  media: ["media frame", "media frames"],
  text: ["text box", "text boxes"],
  vector: ["shape", "shapes"],
};

/** "2 text boxes, 1 logo" for a multi-selection's title. */
export function describeRefs(refs: readonly ElementRef[]): string {
  const counts = new Map<ElementRef["element"], number>();
  for (const ref of refs) counts.set(ref.element, (counts.get(ref.element) ?? 0) + 1);
  return [...counts].map(([element, count]) => `${count} ${kindNames[element][count === 1 ? 0 : 1]}`).join(", ");
}

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";

/**
 * Aligns every listed element to an edge or center line of `to`: the slide
 * for one element, the group's box for several (like Figma's align buttons).
 */
export function alignElements(layout: SlideLayout, refs: readonly ElementRef[], edge: AlignEdge, to: Rect): SlideLayout {
  return mapElementRects(layout, refs, (rect) => {
    switch (edge) {
      case "left": return { ...rect, x: to.x };
      case "center": return { ...rect, x: to.x + (to.width - rect.width) / 2 };
      case "right": return { ...rect, x: to.x + to.width - rect.width };
      case "top": return { ...rect, y: to.y };
      case "middle": return { ...rect, y: to.y + (to.height - rect.height) / 2 };
      case "bottom": return { ...rect, y: to.y + to.height - rect.height };
    }
  });
}

// A side or corner of an element's frame, by compass point.
export type FrameEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/**
 * The frame after dragging one edge or corner by (dx, dy): the opposite side
 * stays put, and neither size goes below 16px. `snap` rounds the moved edge.
 */
export function resizeFromEdge(rect: Rect, edge: FrameEdge, dx: number, dy: number, snap: (value: number) => number = Math.round): Rect {
  const min = 16;
  let { height, width, x, y } = rect;
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  if (edge.includes("e")) width = Math.max(min, snap(right + dx) - rect.x);
  if (edge.includes("w")) {
    x = Math.min(right - min, snap(rect.x + dx));
    width = right - x;
  }
  if (edge.includes("s")) height = Math.max(min, snap(bottom + dy) - rect.y);
  if (edge.includes("n")) {
    y = Math.min(bottom - min, snap(rect.y + dy));
    height = bottom - y;
  }
  return { height, width, x, y };
}

/** Stable back-to-front order, preserving old projects and appending new elements. */
export function orderedElements(layout: SlideLayout): ElementRef[] {
  const all: ElementRef[] = [
    ...(layout.mediaFrames ?? []).map(({id}) => ({ element: "media" as const, id })),
    ...layout.texts.map(({id}) => ({ element: "text" as const, id })),
    ...(layout.vectors ?? []).map(({id}) => ({ element: "vector" as const, id })),
    ...(layout.logos ?? []).map(({id}) => ({ element: "logo" as const, id })),
  ];
  const result: ElementRef[] = [];
  for (const ref of [...(layout.order ?? []), ...all]) {
    if (all.some(item => sameRef(item, ref)) && !result.some(item => sameRef(item, ref))) result.push(ref);
  }
  return result;
}
export function moveLayer(layout: SlideLayout, ref: ElementRef, direction: -1 | 1): SlideLayout {
  const order = orderedElements(layout);
  const index = order.findIndex(item => sameRef(item, ref));
  const next = index + direction;
  if (index < 0 || next < 0 || next >= order.length) return layout;
  [order[index], order[next]] = [order[next]!, order[index]!];
  return { ...layout, order };
}
export const opacityKey = (ref: ElementRef) => `${ref.element}:${ref.id}`;

/** Shift resizing preserves the starting proportions, including portrait media. */
export function proportionalSize(frame: Rect, dx: number, dy: number): Pick<Rect, "width" | "height"> {
  const delta = Math.abs(dx / frame.width) >= Math.abs(dy / frame.height) ? dx / frame.width : dy / frame.height;
  const scale = Math.max(16 / frame.width, 16 / frame.height, 1 + delta);
  return { width: frame.width * scale, height: frame.height * scale };
}

// --- Layer order, hide and lock ---------------------------------------------

export type LayerMove = "front" | "forward" | "backward" | "back";

/** Bring to front / forward / backward / send to back, like Figma's Arrange. */
export function arrangeLayers(layout: SlideLayout, refs: readonly ElementRef[], move: LayerMove): SlideLayout {
  if (refs.length === 1 && (move === "forward" || move === "backward")) return moveLayer(layout, refs[0]!, move === "forward" ? 1 : -1);
  const order = orderedElements(layout);
  const chosen = order.filter((item) => refs.some((ref) => sameRef(item, ref)));
  if (chosen.length === 0) return layout;
  const rest = order.filter((item) => !chosen.some((ref) => sameRef(item, ref)));
  let next: ElementRef[];
  if (move === "front") next = [...rest, ...chosen];
  else if (move === "back") next = [...chosen, ...rest];
  else {
    // Several elements step together past the nearest unselected neighbour.
    const indexOf = (ref: ElementRef) => order.findIndex((item) => sameRef(item, ref));
    const top = indexOf(chosen.at(-1)!);
    const bottom = indexOf(chosen[0]!);
    const neighbour = move === "forward"
      ? rest.find((item) => indexOf(item) > top)
      : rest.filter((item) => indexOf(item) < bottom).at(-1);
    if (!neighbour) return layout;
    const at = rest.findIndex((item) => sameRef(item, neighbour)) + (move === "forward" ? 1 : 0);
    next = [...rest.slice(0, at), ...chosen, ...rest.slice(at)];
  }
  return next.every((item, index) => sameRef(item, order[index]!)) ? layout : { ...layout, order: next };
}

export const isHidden = (layout: SlideLayout, ref: ElementRef): boolean => !!layout.hidden?.includes(opacityKey(ref));
export const isLocked = (layout: SlideLayout, ref: ElementRef): boolean => !!layout.locked?.includes(opacityKey(ref));

/** Shows or hides (or locks and unlocks) one layer. */
export function toggleLayerFlag(layout: SlideLayout, ref: ElementRef, flag: "hidden" | "locked"): SlideLayout {
  const key = opacityKey(ref);
  const current = layout[flag] ?? [];
  const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
  const { [flag]: _old, ...rest } = layout;
  return next.length ? { ...rest, [flag]: next } : rest;
}

// --- Picking ------------------------------------------------------------------

const contains = (rect: Rect, point: Readonly<{ x: number; y: number }>) =>
  point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;

/** Visible, unlocked elements under a point, topmost first. */
export function elementsAt(layout: SlideLayout, point: Readonly<{ x: number; y: number }>): ElementRef[] {
  return orderedElements(layout).reverse().filter((ref) => {
    if (isHidden(layout, ref) || isLocked(layout, ref)) return false;
    const rect = elementRect(layout, ref);
    return rect ? contains(rect, point) : false;
  });
}

/**
 * Alt/Cmd-click: the element under the one picked last at this point, cycling
 * back to the top one after the bottom one.
 */
export function elementBelow(layout: SlideLayout, point: Readonly<{ x: number; y: number }>, current: readonly ElementRef[]): ElementRef | null {
  const stack = elementsAt(layout, point);
  if (stack.length === 0) return null;
  const at = stack.findIndex((ref) => current.some((item) => sameRef(item, ref)));
  return stack[at < 0 ? Math.min(1, stack.length - 1) : (at + 1) % stack.length]!;
}

/** Marquee selection: visible, unlocked elements the box touches. */
export function elementsInRect(layout: SlideLayout, box: Rect): ElementRef[] {
  return orderedElements(layout).filter((ref) => {
    if (isHidden(layout, ref) || isLocked(layout, ref)) return false;
    const rect = elementRect(layout, ref);
    return !!rect && rect.x < box.x + box.width && rect.x + rect.width > box.x && rect.y < box.y + box.height && rect.y + rect.height > box.y;
  });
}

// --- Copy, paste and duplicate ------------------------------------------------

type ElementData =
  | Readonly<{ element: "text"; item: SlideLayout["texts"][number] }>
  | Readonly<{ element: "vector"; item: NonNullable<SlideLayout["vectors"]>[number] }>
  | Readonly<{ element: "media"; item: NonNullable<SlideLayout["mediaFrames"]>[number] }>
  | Readonly<{ element: "logo"; item: NonNullable<SlideLayout["logos"]>[number] }>;

/** Copied elements, back to front, with their opacity. */
export type ElementClip = Readonly<{ items: readonly (ElementData & Readonly<{ opacity?: number }>)[] }>;

export function copyElements(layout: SlideLayout, refs: readonly ElementRef[]): ElementClip {
  const items = orderedElements(layout).filter((ref) => refs.some((item) => sameRef(item, ref))).flatMap((ref): ElementClip["items"][number][] => {
    const opacity = layout.opacity?.[opacityKey(ref)];
    const extra = opacity === undefined ? {} : { opacity };
    switch (ref.element) {
      case "text": { const item = layout.texts.find((entry) => entry.id === ref.id); return item ? [{ element: "text", item, ...extra }] : []; }
      case "vector": { const item = layout.vectors?.find((entry) => entry.id === ref.id); return item ? [{ element: "vector", item, ...extra }] : []; }
      case "media": { const item = layout.mediaFrames?.find((entry) => entry.id === ref.id); return item ? [{ element: "media", item, ...extra }] : []; }
      case "logo": { const item = layout.logos?.find((entry) => entry.id === ref.id); return item ? [{ element: "logo", item, ...extra }] : []; }
    }
  });
  return { items };
}

let pasteCounter = 0;
const freshId = (element: ElementRef["element"]) => `${element}-${Date.now().toString(36)}-p${(pasteCounter += 1).toString(36)}`;

/**
 * Adds copies of the clip's elements on top, shifted by `offset`, with new
 * ids. Returns the layout and the new elements (to select them).
 */
export function pasteElements(layout: SlideLayout, clip: ElementClip, offset: Readonly<{ x: number; y: number }>): { layout: SlideLayout; refs: ElementRef[] } {
  let next: SlideLayout = layout;
  const refs: ElementRef[] = [];
  const opacity: Record<string, number> = { ...layout.opacity };
  for (const entry of clip.items) {
    const id = freshId(entry.element);
    const moved = { ...entry.item, id, x: entry.item.x + offset.x, y: entry.item.y + offset.y };
    if (entry.element === "text") next = { ...next, texts: [...next.texts, moved as SlideLayout["texts"][number]] };
    if (entry.element === "vector") next = { ...next, vectors: [...(next.vectors ?? []), moved as NonNullable<SlideLayout["vectors"]>[number]] };
    if (entry.element === "media") next = { ...next, mediaFrames: [...(next.mediaFrames ?? []), moved as NonNullable<SlideLayout["mediaFrames"]>[number]] };
    if (entry.element === "logo") next = { ...next, logos: [...(next.logos ?? []), moved as NonNullable<SlideLayout["logos"]>[number]] };
    const ref = { element: entry.element, id };
    if (entry.opacity !== undefined) opacity[opacityKey(ref)] = entry.opacity;
    refs.push(ref);
  }
  next = { ...next, order: [...orderedElements(layout), ...refs], ...(Object.keys(opacity).length ? { opacity } : {}) };
  return { layout: next, refs };
}

/** Moves one layer to `index` in back-to-front order (dragging a row in Layers). */
export function moveLayerTo(layout: SlideLayout, ref: ElementRef, index: number): SlideLayout {
  const order = orderedElements(layout);
  const from = order.findIndex((item) => sameRef(item, ref));
  const to = Math.max(0, Math.min(order.length - 1, Math.round(index)));
  if (from < 0 || from === to) return layout;
  const next = order.filter((item) => !sameRef(item, ref));
  next.splice(to, 0, order[from]!);
  return { ...layout, order: next };
}
