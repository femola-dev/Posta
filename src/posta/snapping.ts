// Snapping while dragging on the canvas: an element's edges and center snap
// to the slide's edges, center and safe margins and to the other elements'
// edges and centers, and the lines it snapped to show as guides. Independent
// of the workspace background (the pixel grid is only something to look at).
// Pure functions; SlideEditor.tsx applies them.

import { elementRect, isHidden, orderedElements, sameRef, type Rect } from "./elements";
import type { ElementRef, SlideLayout } from "./layout";

export const snapTarget = "editor.snap";

/** Snapping is on unless switched off (`editor.snap` false). */
export const readSnapping = (values: Readonly<Record<string, unknown>>): boolean => values[snapTarget] !== false;

export type SnapLines = Readonly<{ x: readonly number[]; y: readonly number[] }>;
// A guide across the whole slide at `at` (x for a vertical line).
export type SnapGuide = Readonly<{ axis: "x" | "y"; at: number }>;

/** Everything a moving element can snap to, leaving out the elements being moved. */
export function snapLines(
  layout: SlideLayout,
  moving: readonly ElementRef[],
  frame: Readonly<{ height: number; width: number }>,
  margin: number,
): SnapLines {
  const x = [0, frame.width / 2, frame.width, margin, frame.width - margin];
  const y = [0, frame.height / 2, frame.height, margin, frame.height - margin];
  for (const ref of orderedElements(layout)) {
    if (moving.some((item) => sameRef(item, ref)) || isHidden(layout, ref)) continue;
    const rect = elementRect(layout, ref);
    if (!rect) continue;
    x.push(rect.x, rect.x + rect.width / 2, rect.x + rect.width);
    y.push(rect.y, rect.y + rect.height / 2, rect.y + rect.height);
  }
  return { x, y };
}

function nearest(values: readonly number[], lines: readonly number[], threshold: number): { delta: number; line: number } | null {
  let best: { delta: number; line: number } | null = null;
  for (const value of values) {
    for (const line of lines) {
      const delta = line - value;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, line };
    }
  }
  return best;
}

/** Moves `rect` by up to `threshold` so an edge or its center lands on a line. */
export function snapMove(rect: Rect, lines: SnapLines, threshold: number): { dx: number; dy: number; guides: SnapGuide[] } {
  const x = nearest([rect.x, rect.x + rect.width / 2, rect.x + rect.width], lines.x, threshold);
  const y = nearest([rect.y, rect.y + rect.height / 2, rect.y + rect.height], lines.y, threshold);
  return {
    dx: x?.delta ?? 0,
    dy: y?.delta ?? 0,
    guides: [...(x ? [{ axis: "x" as const, at: x.line }] : []), ...(y ? [{ axis: "y" as const, at: y.line }] : [])],
  };
}

/** One edge being resized: the value it snaps to, and its guide. */
export function snapEdge(value: number, axis: "x" | "y", lines: SnapLines, threshold: number): { guide: SnapGuide | null; value: number } {
  const hit = nearest([value], lines[axis], threshold);
  return hit ? { guide: { at: hit.line, axis }, value: hit.line } : { guide: null, value };
}
