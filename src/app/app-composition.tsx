import {
  getToolcraftFiniteArtboardRect,
  getToolcraftTimelinePlaybackTime,
} from "@/toolcraft/runtime";
import { composeToolcraftApp } from "@/toolcraft/runtime/react";
import { setToolcraftCanvasCenterResolver } from "@/toolcraft/runtime/state/canvas-reducer";

import { renderSlide } from "../posta/render-slide";
import {
  resolveLogo,
  resolveFramedMedia,
  resolveSlideFonts,
  resolveVectorSources,
  resolveSlideMedia,
} from "../posta/slide-sources";
import { emptySlideLayout, readSlideLayout } from "../posta/layout";
import { postaTargets, readBrand, readDeck, readSelectedSlide, slideGap, type PostaMediaAsset } from "../posta/slide-model";
import { returnToArchivedBuild } from "../posta/build-navigation";
import { appSchema } from "./app-schema";
import { CanvasRulers } from "./CanvasRulers";
import { PostaCanvas } from "./PostaCanvas";
import { EditorHosts } from "./EditorHosts";
import { FontsControl } from "./FontsControl";
import { InsertControl } from "./InsertControl";
import { LogoControl } from "./LogoControl";
import { MovementControl } from "./MovementControl";
import { MediaControl } from "./MediaControl";
import {
  colorControlType,
  fontsControlType,
  insertControlType,
  logoControlType,
  mediaControlType,
  movementControlType,
  slidesControlType,
  typographyControlType,
} from "./posta-controls";
import { SlidesControl } from "./SlidesControl";
import { TypographyControl } from "./TypographyControl";
import { ColorControl } from "./ColorControl";
import { VersionMenu } from "./VersionMenu";
import { postaPipeline } from "./posta-pipeline";

returnToArchivedBuild();

// "Center canvas" fits the whole row of slides into the part of the screen
// the rulers, the floating controls panel and the toolbar leave free, and
// centers it there. Format and slide-count changes and a fresh workspace use
// it too, so whatever gets added is on screen. Reads the viewport and panel
// size from the DOM; outside a browser it falls back to the old fixed
// allowance and keeps the zoom.
const controlsPanelAllowance = 320;
const rulerSize = 24;
const fitPadding = 32;
setToolcraftCanvasCenterResolver((state) => {
  const count = readDeck(state.values, state.mediaAssets as readonly PostaMediaAsset[]).slides.length;
  const { height, width } = state.canvas.size;
  const rowWidth = count * width + (count - 1) * slideGap;
  const shift = ((count - 1) * (width + slideGap)) / 2;
  const viewport = typeof document === "undefined"
    ? null
    : document.querySelector('[data-slot="toolcraft-runtime-canvas"]')?.getBoundingClientRect();
  if (!viewport || viewport.width === 0) {
    return { x: -shift * (state.canvas.zoom / 100) - controlsPanelAllowance / 2, y: 0 };
  }
  const panel = document.querySelector("[data-toolcraft-controls-panel-shell]")?.getBoundingClientRect();
  const panelLeft = panel && panel.width > 0 && panel.left > viewport.left + viewport.width / 2
    ? panel.left - viewport.left
    : viewport.width - controlsPanelAllowance;
  // Free area: right of the left ruler, below the top ruler and version menu,
  // left of the panel, above the bottom toolbar.
  const free = { bottom: viewport.height - 64, left: rulerSize, right: panelLeft - 12, top: rulerSize + 40 };
  const freeWidth = Math.max(80, free.right - free.left - 2 * fitPadding);
  const freeHeight = Math.max(80, free.bottom - free.top - 2 * fitPadding);
  const zoom = Math.floor(Math.min(100, (freeWidth / rowWidth) * 100, (freeHeight / height) * 100));
  const scale = Math.max(25, zoom) / 100;
  return {
    x: (free.left + free.right) / 2 - viewport.width / 2 - shift * scale,
    y: (free.top + free.bottom) / 2 - viewport.height / 2,
    zoom,
  };
});

export const appComposition = composeToolcraftApp(appSchema, {
  // The version menu, plus the always-mounted media library and logo
  // placement (kept outside the canvas so its pointer handlers never see them).
  chrome: { topLeft: <><VersionMenu /><EditorHosts /></> },
  controls: {
    renderers: {
      [colorControlType]: ColorControl,
      [fontsControlType]: FontsControl,
      [insertControlType]: InsertControl,
      [logoControlType]: LogoControl,
      [mediaControlType]: MediaControl,
      [movementControlType]: MovementControl,
      [slidesControlType]: SlidesControl,
      [typographyControlType]: TypographyControl,
    },
  },
  renderer: { pipelineRegistration: postaPipeline },
  scene: {
    canvasContent: <PostaCanvas />,
    canvasOverlay: <CanvasRulers />,
    rasterFrameRenderer: {
      baseFileName: "posta-slide",
      renderFrame: async ({ context, frame, rendererPipeline, signal, state, timeSeconds }) => {
        const mediaAssets = state.mediaAssets as readonly PostaMediaAsset[];
        // Export saves the selected slide (the first one when nothing is selected).
        const slide = readSelectedSlide(state.values, mediaAssets);
        const layout = slide ? readSlideLayout(state.values[postaTargets.layout], slide.id) : emptySlideLayout;
        const [, logo, media, framedMedia, vectorSources] = await Promise.all([
          resolveSlideFonts(mediaAssets, layout),
          resolveLogo(mediaAssets),
          slide
            ? resolveSlideMedia(
                slide,
                getToolcraftTimelinePlaybackTime({
                  currentTimeSeconds: timeSeconds,
                  durationSeconds: state.timeline.durationSeconds,
                  isLooping: state.timeline.isLooping,
                }),
                signal,
              )
            : null,
          resolveFramedMedia(layout, mediaAssets, getToolcraftTimelinePlaybackTime({ currentTimeSeconds: timeSeconds, durationSeconds: state.timeline.durationSeconds, isLooping: state.timeline.isLooping }), signal),
          resolveVectorSources(layout),
        ]);
        signal.throwIfAborted();
        const draw = () =>
          // The frame spans every slide; the export crop is slide 1's spot, so
          // the selected slide is drawn there at one slide's size.
          renderSlide(context, { ...frame, height: state.canvas.size.height, width: state.canvas.size.width }, {
            brand: readBrand(state.values),
            framedMedia,
            layout,
            logo,
            media,
            vectorSources,
            slide,
          });
        if (rendererPipeline) {
          await rendererPipeline.runPass(postaPipeline.getPass("export"), undefined, draw);
        } else {
          draw();
        }
      },
    },
    renderDefaultCanvasMedia: false,
    // Slide 1 sits on the artboard (the export frame); the rest follow to its right.
    sceneBoundsProvider: ({ state }) => {
      const artboard = getToolcraftFiniteArtboardRect(state.canvas.size);
      const count = readDeck(state.values, state.mediaAssets as readonly PostaMediaAsset[]).slides.length;
      return [{ ...artboard, width: count * artboard.width + (count - 1) * slideGap }];
    },
  },
});
