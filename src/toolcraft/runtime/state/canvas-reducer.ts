import {
  clampToolcraftCanvasZoom,
  toolcraftCanvasZoomDefault,
  toolcraftCanvasZoomStep,
  zoomToolcraftCanvasOffset,
} from "./canvas-zoom";
import { normalizeToolcraftCanvasModeForBackground } from "./canvas-background-state";
import { commitToolcraftStatePatch } from "./history-patches";
import { tagToolcraftCanvasStateHistoryPatch } from "./history-patch-metadata";
import {
  asToolcraftCanvasSizeDimension,
  getToolcraftCanvasAspectRatioFromSize,
  normalizeToolcraftCanvasAspectRatioValue,
  toolcraftCanvasAspectRatioTarget,
  toolcraftCanvasSizeHeightTarget,
  toolcraftCanvasSizeWidthTarget,
} from "./canvas-state";
import type {
  ToolcraftCommand,
  ToolcraftState,
} from "./types";

type ToolcraftCanvasCommand = Extract<
  ToolcraftCommand,
  {
    type:
      | "canvas.center"
      | "canvas.applySettings"
      | "canvas.panBy"
      | "canvas.setOffset"
      | "canvas.setSize"
      | "canvas.setViewport"
      | "canvas.zoomIn"
      | "canvas.zoomOut"
      | "canvas.zoomReset";
  }
>;

// Posta fork: a product can center the view on more than the artboard (Posta
// centers on its whole row of slides). Returns the canvas offset to use, and
// optionally a zoom so Center canvas can also fit the slides to the screen.
// It reads the request from the command, not from outside state: a reducer can
// run more than once for one command.
type CanvasCenterResolver = (state: ToolcraftState, request: { wholeDeck: boolean }) => { x: number; y: number; zoom?: number };
let canvasCenterResolver: CanvasCenterResolver | null = null;
export function setToolcraftCanvasCenterResolver(resolver: CanvasCenterResolver | null): void {
  canvasCenterResolver = resolver;
}

export function reduceToolcraftCanvasCommand(
  state: ToolcraftState,
  command: ToolcraftCanvasCommand,
): ToolcraftState {
  switch (command.type) {
    case "canvas.applySettings": {
      const width = asToolcraftCanvasSizeDimension(command.size.width);
      const height = asToolcraftCanvasSizeDimension(command.size.height);

      if (width === null || height === null) {
        return state;
      }

      const size = { height, unit: "px" as const, width };
      const aspectRatio = command.aspectRatio === undefined
        ? getToolcraftCanvasAspectRatioFromSize(size)
        : normalizeToolcraftCanvasAspectRatioValue(command.aspectRatio, size);
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      const mode = normalizeToolcraftCanvasModeForBackground({
        mode: command.mode,
        schema: state.schema,
        values: state.values,
      });

      if (state.canvas.mode !== mode) {
        before["canvas.mode"] = state.canvas.mode;
        after["canvas.mode"] = mode;
      }

      if (
        state.canvas.size.width !== size.width ||
        state.canvas.size.height !== size.height
      ) {
        before["canvas.size"] = state.canvas.size;
        after["canvas.size"] = size;
      }

      for (const [target, value] of [
        [toolcraftCanvasAspectRatioTarget, aspectRatio],
        [toolcraftCanvasSizeWidthTarget, size.width],
        [toolcraftCanvasSizeHeightTarget, size.height],
      ] as const) {
        if (
          (target in state.values || target in state.defaults) &&
          !Object.is(state.values[target], value)
        ) {
          before[target] = state.values[target];
          after[target] = value;
        }
      }

      if (Object.keys(after).length === 0) {
        return state;
      }

      return commitToolcraftStatePatch(
        state,
        tagToolcraftCanvasStateHistoryPatch({
          after,
          before,
          label: command.label ?? "Import settings",
        }),
        { group: command.historyGroup, mode: command.history },
      );
    }

    case "canvas.setOffset":
      return {
        ...state,
        canvas: {
          ...state.canvas,
          offset: command.offset,
        },
      };

    case "canvas.panBy":
      return {
        ...state,
        canvas: {
          ...state.canvas,
          offset: {
            x: state.canvas.offset.x + command.delta.x,
            y: state.canvas.offset.y + command.delta.y,
          },
        },
      };

    case "canvas.setSize":
      return commitToolcraftStatePatch(
        state,
        tagToolcraftCanvasStateHistoryPatch({
          after: { "canvas.size": command.size },
          before: { "canvas.size": state.canvas.size },
          label: "Resize canvas",
        }),
      );

    case "canvas.center": {
      const center = canvasCenterResolver ? canvasCenterResolver(state, { wholeDeck: command.wholeDeck === true }) : { x: 0, y: 0 };
      return {
        ...state,
        canvas: {
          ...state.canvas,
          offset: { x: center.x, y: center.y },
          zoom: center.zoom === undefined ? state.canvas.zoom : clampToolcraftCanvasZoom(center.zoom),
        },
      };
    }

    case "canvas.zoomIn":
    case "canvas.zoomOut":
    case "canvas.zoomReset": {
      const zoom = command.type === "canvas.zoomReset"
        ? toolcraftCanvasZoomDefault
        : clampToolcraftCanvasZoom(state.canvas.zoom +
            (command.type === "canvas.zoomIn" ? toolcraftCanvasZoomStep : -toolcraftCanvasZoomStep));
      return {
        ...state,
        canvas: {
          ...state.canvas,
          zoom,
          offset: zoomToolcraftCanvasOffset(state.canvas.offset, state.canvas.zoom, zoom),
        },
      };
    }

    case "canvas.setViewport":
      return {
        ...state,
        canvas: {
          ...state.canvas,
          offset: command.offset,
          zoom: clampToolcraftCanvasZoom(command.zoom),
        },
      };
  }
}
