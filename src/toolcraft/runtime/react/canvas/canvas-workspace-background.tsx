"use client";

import * as React from "react";

import { CanvasDotPattern } from "@/toolcraft/ui";
import { toolcraftCanvasWorkspaceBackgroundTarget } from "../../schema/runtime-targets";
import { useToolcraftSelector, useToolcraftValue } from "../app-shell/use-toolcraft";
import { useCanvasViewportTransform } from "./canvas-viewport-world";

function WorkspaceDots({ color }: { color?: string }): React.JSX.Element {
  const { offsetX, offsetY, zoom } = useCanvasViewportTransform();
  return <CanvasDotPattern color={color} offset={{ x: offsetX, y: offsetY }} scale={zoom / 100} />;
}

// Posta: the pixel grid is drawn in scene pixels (16px cells) from the
// artboard's top-left corner, the origin slides, rulers and snapping use, so
// every slide's edge and every snapped element sit on a grid line at any
// zoom. When cells get too small to see, every 2nd, 4th, … line is drawn.
const pixelGridCell = 16;
const minScreenCell = 6;

function WorkspacePixelGrid(): React.JSX.Element {
  const { offsetX, offsetY, zoom } = useCanvasViewportTransform();
  const size = useToolcraftSelector((state) => state.canvas.size);
  const root = React.useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = React.useState({ height: 0, width: 0 });
  React.useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () => setViewport({ height: node.clientHeight, width: node.clientWidth });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const scale = zoom / 100;
  let cell = pixelGridCell * scale;
  while (cell < minScreenCell) cell *= 2;
  // The artboard is centered on the world origin (canvas-viewport-world).
  const originX = viewport.width / 2 + offsetX - (size.width * scale) / 2;
  const originY = viewport.height / 2 + offsetY - (size.height * scale) / 2;
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-posta-pixel-grid=""
    data-cell={cell} data-origin-x={originX} data-origin-y={originY} ref={root}
    style={{ backgroundImage: "linear-gradient(to right, color-mix(in oklab, currentColor 10%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, currentColor 10%, transparent) 1px, transparent 1px)", backgroundPosition: `${originX}px ${originY}px`, backgroundSize: `${cell}px ${cell}px`, color: "var(--foreground)" }} />;
}

export function CanvasWorkspaceBackground(): React.JSX.Element | null {
  const mode = useToolcraftValue(toolcraftCanvasWorkspaceBackgroundTarget);
  if (mode === "dots") return <WorkspaceDots />;
  if (mode === "pixel-grid") return <WorkspacePixelGrid />;
  return null;
}
