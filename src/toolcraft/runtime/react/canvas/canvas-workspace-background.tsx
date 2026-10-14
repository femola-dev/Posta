"use client";

import { CanvasDotPattern } from "@/toolcraft/ui";
import { toolcraftCanvasWorkspaceBackgroundTarget } from "../../schema/runtime-targets";
import { useToolcraftValue } from "../app-shell/use-toolcraft";
import { useCanvasViewportTransform } from "./canvas-viewport-world";

function WorkspaceDots({ color }: { color?: string }): React.JSX.Element {
  const { offsetX, offsetY, zoom } = useCanvasViewportTransform();
  return <CanvasDotPattern color={color} offset={{ x: offsetX, y: offsetY }} scale={zoom / 100} />;
}

function WorkspacePixelGrid(): React.JSX.Element {
  const { offsetX, offsetY, zoom } = useCanvasViewportTransform();
  const cell = Math.max(8, 16 * zoom / 100);
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-posta-pixel-grid=""
    style={{ backgroundImage: "linear-gradient(to right, color-mix(in oklab, currentColor 10%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, currentColor 10%, transparent) 1px, transparent 1px)", backgroundPosition: `${offsetX}px ${offsetY}px`, backgroundSize: `${cell}px ${cell}px`, color: "var(--foreground)" }} />;
}

export function CanvasWorkspaceBackground(): React.JSX.Element | null {
  const mode = useToolcraftValue(toolcraftCanvasWorkspaceBackgroundTarget);
  if (mode === "dots") return <WorkspaceDots />;
  if (mode === "pixel-grid") return <WorkspacePixelGrid />;
  return null;
}
