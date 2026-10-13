import {
  registerToolcraftRendererPipeline,
  type ToolcraftRendererPipelinePassContract,
} from "@/toolcraft/runtime";

import { postaTargets as t } from "../posta/slide-model";

const slideBounds = {
  kind: "intrinsic",
  reason:
    "A slide is exactly the Instagram frame (the artboard); media is cropped or fitted to it by design.",
} as const;

export const postaSourceTargets = [t.deck, t.fonts, t.logo] as const;
export const postaLayoutTargets = [
  t.deck,
  t.guides,
  t.layout,
  t.selection,
  t.colorLight,
  t.colorDark,
  t.colorAccent,
  t.logoAnchor,
  t.logoWidth,
] as const;

const textTargets = [t.layout] as const;

// Video frames are streamed by the WebCodecs hardware decoder that
// source-decode opens; the per-frame preview work is compositing that frame
// with the laid-out text and logo, so playback only invalidates the composite.
export const postaPipeline = registerToolcraftRendererPipeline<{
  "source-decode": ToolcraftRendererPipelinePassContract<void>;
  "text-layout": ToolcraftRendererPipelinePassContract<void>;
  preview: ToolcraftRendererPipelinePassContract<void>;
  export: ToolcraftRendererPipelinePassContract<void>;
}>()({
  interactionInvalidation: [
    {
      interaction: "initial-render",
      invalidates: ["source-decode", "text-layout", "preview"],
      targets: [t.deck],
    },
    {
      interaction: "media-import",
      invalidates: ["source-decode", "text-layout", "preview"],
      targets: [...postaSourceTargets],
    },
    {
      interaction: "control-drag",
      invalidates: ["text-layout", "preview"],
      mustNotInvalidate: ["source-decode"],
      targets: [t.layout],
    },
    {
      interaction: "control-drag",
      invalidates: ["preview"],
      mustNotInvalidate: ["source-decode", "text-layout"],
      targets: [t.logoWidth, "canvas.renderScale"],
    },
    {
      interaction: "control-change",
      invalidates: ["preview"],
      mustNotInvalidate: ["source-decode", "text-layout"],
      targets: [t.guides, t.selection, t.colorLight, t.colorDark, t.colorAccent, t.logoAnchor],
    },
    {
      interaction: "control-change",
      invalidates: [],
      mustNotInvalidate: ["source-decode", "text-layout", "preview"],
      targets: [
        "export.includeBackground",
        "appearance.background",
        "export.image.format",
        "export.image.resolution",
        "export.video.format",
        "export.video.resolution",
        "canvas.infinity",
      ],
    },
    {
      interaction: "control-change",
      invalidates: ["text-layout", "preview"],
      mustNotInvalidate: ["source-decode"],
      targets: ["canvas.size.width", "canvas.size.height", "canvas.aspectRatio"],
    },
    { interaction: "viewport-drag", invalidates: [], mustNotInvalidate: ["source-decode", "text-layout", "preview"], targets: ["canvas.offset"] },
    { interaction: "viewport-zoom", invalidates: ["preview"], mustNotInvalidate: ["source-decode", "text-layout"], targets: ["canvas.zoom"] },
    { interaction: "timeline-playback", invalidates: ["preview"], mustNotInvalidate: ["source-decode", "text-layout"], targets: ["timeline.time"] },
    { interaction: "timeline-scrub", invalidates: ["preview"], mustNotInvalidate: ["source-decode", "text-layout"], targets: ["timeline.time"] },
    { interaction: "export", invalidates: ["export"], mustNotInvalidate: ["preview"], targets: ["actions.output"] },
  ],
  passes: [
    {
      cacheKey: ["media id", "presentation url"],
      cost: { dimensions: [], frequency: "discrete", relationship: "constant" },
      id: "source-decode",
      inputs: [...postaSourceTargets],
      invalidatedBy: [...postaSourceTargets],
      kind: "decode",
      lifecycle: { cache: "memoized", resourceScope: "source" },
      output: "source",
      quality: "full",
      runsOn: "main",
      sceneBounds: slideBounds,
    },
    {
      cacheKey: ["slide text boxes"],
      cost: { dimensions: [], frequency: "interaction", relationship: "constant" },
      id: "text-layout",
      inputs: [...textTargets, "canvas.size.width"],
      invalidatedBy: [...textTargets, "canvas.size.width"],
      kind: "text-layout",
      lifecycle: { cache: "memoized", resourceScope: "interaction" },
      output: "intermediate",
      quality: "full",
      runsOn: "main",
      sceneBounds: slideBounds,
    },
    {
      cost: { dimensions: [], frequency: "frame", relationship: "constant" },
      id: "preview",
      inputs: [...postaLayoutTargets, "timeline.time", "canvas.renderScale", "canvas.zoom"],
      invalidatedBy: [...postaLayoutTargets, "timeline.time", "canvas.renderScale", "canvas.zoom"],
      kind: "composite",
      lifecycle: { cache: "none", resourceScope: "call" },
      output: "preview",
      quality: "retina",
      runsOn: "main",
      sceneBounds: slideBounds,
    },
    {
      cost: { dimensions: ["export-edge"], frequency: "batch", relationship: "quadratic" },
      id: "export",
      inputs: [...postaLayoutTargets, "timeline.time", "export.image.resolution", "export.image.format"],
      invalidatedBy: ["export", "timeline.time"],
      kind: "export",
      lifecycle: { cache: "none", resourceScope: "call" },
      output: "export",
      quality: "export",
      runsOn: "main",
    },
  ],
  runtimeId: "posta-canvas2d-v1",
});
