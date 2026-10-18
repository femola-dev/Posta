import type { ToolcraftRendererPipelineClient } from "../rendering";
import type { ReadonlyToolcraftState } from "../state/readonly-state";
import type { ToolcraftExportFrame } from "./export-frame";
import type { ToolcraftProductExportBoundsProvider } from "./product-export-bounds";

export type ToolcraftProductExportFrameContext = Readonly<{
  context: CanvasRenderingContext2D;
  frame: ToolcraftExportFrame;
  pixelRatio: number;
  rendererPipeline: ToolcraftRendererPipelineClient | null;
  signal: AbortSignal;
  state: ReadonlyToolcraftState;
  timeSeconds: number;
  timelineProgress: number;
}>;

export type ToolcraftProductExportFrameRenderer = (
  context: ToolcraftProductExportFrameContext,
) => PromiseLike<void> | void;

export type ToolcraftProductExportRenderer = Readonly<{
  baseFileName: string;
  // Posta: names the file from the state being exported (posta-02.png for
  // slide 2); baseFileName is the fallback.
  fileName?: (state: ReadonlyToolcraftState) => string;
  getContentBounds?: ToolcraftProductExportBoundsProvider;
  renderFrame: ToolcraftProductExportFrameRenderer;
}>;

/** The download's base name: the renderer's fileName for this state, else its baseFileName. */
export function resolveToolcraftExportBaseFileName(
  renderer: ToolcraftProductExportRenderer | undefined,
  state: ReadonlyToolcraftState,
): string {
  return renderer?.fileName?.(state) || renderer?.baseFileName || "toolcraft-export";
}
