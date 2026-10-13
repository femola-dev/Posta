import {
  getToolcraftFiniteArtboardRect,
  getToolcraftTimelinePlaybackTime,
} from "@/toolcraft/runtime";
import { composeToolcraftApp } from "@/toolcraft/runtime/react";
import { setToolcraftCanvasCenterResolver } from "@/toolcraft/runtime/state/canvas-reducer";

import { renderSlide } from "../posta/render-slide";
import {
  resolveLogo,
  resolveSlideFonts,
  resolveSlideMedia,
} from "../posta/slide-sources";
import { emptySlideLayout, readSlideLayout } from "../posta/layout";
import { postaTargets, readBrand, readDeck, readSelectedSlide, slideGap, type PostaMediaAsset } from "../posta/slide-model";
import { returnToArchivedBuild } from "../posta/build-navigation";
import { appSchema } from "./app-schema";
import { PostaCanvas } from "./PostaCanvas";
import { MovementControl } from "./MovementControl";
import { MediaControl } from "./MediaControl";
import { mediaControlType, movementControlType, slidesControlType, typographyControlType } from "./posta-controls";
import { SlidesControl } from "./SlidesControl";
import { TypographyControl } from "./TypographyControl";
import { VersionMenu } from "./VersionMenu";
import { postaPipeline } from "./posta-pipeline";

returnToArchivedBuild();

// "Center canvas" centers the whole row of slides, not just slide 1, in the
// part of the screen the floating controls panel (about 320px) leaves free.
const controlsPanelAllowance = 320;
setToolcraftCanvasCenterResolver((state) => {
  const count = readDeck(state.values, state.mediaAssets as readonly PostaMediaAsset[]).slides.length;
  const shift = ((count - 1) * (state.canvas.size.width + slideGap)) / 2;
  return { x: -shift * (state.canvas.zoom / 100) - controlsPanelAllowance / 2, y: 0 };
});

export const appComposition = composeToolcraftApp(appSchema, {
  chrome: { topLeft: <VersionMenu /> },
  controls: {
    renderers: {
      [mediaControlType]: MediaControl,
      [movementControlType]: MovementControl,
      [slidesControlType]: SlidesControl,
      [typographyControlType]: TypographyControl,
    },
  },
  renderer: { pipelineRegistration: postaPipeline },
  scene: {
    canvasContent: <PostaCanvas />,
    rasterFrameRenderer: {
      baseFileName: "posta-slide",
      renderFrame: async ({ context, frame, rendererPipeline, signal, state, timeSeconds }) => {
        const mediaAssets = state.mediaAssets as readonly PostaMediaAsset[];
        // Export saves the selected slide (the first one when nothing is selected).
        const slide = readSelectedSlide(state.values, mediaAssets);
        const layout = slide ? readSlideLayout(state.values[postaTargets.layout], slide.id) : emptySlideLayout;
        const [, logo, media] = await Promise.all([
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
        ]);
        signal.throwIfAborted();
        const draw = () =>
          // The frame spans every slide; the export crop is slide 1's spot, so
          // the selected slide is drawn there at one slide's size.
          renderSlide(context, { ...frame, height: state.canvas.size.height, width: state.canvas.size.width }, {
            brand: readBrand(state.values),
            layout,
            logo,
            media,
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
