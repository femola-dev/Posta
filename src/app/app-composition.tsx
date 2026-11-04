import {
  getToolcraftFiniteArtboardRect,
  getToolcraftTimelinePlaybackTime,
} from "@/toolcraft/runtime";
import { composeToolcraftApp } from "@/toolcraft/runtime/react";
import { panelIcons, setControlSectionHelpIcon } from "@/toolcraft/ui";
import { setToolcraftControlsSectionGroups } from "@/toolcraft/runtime/react/controls-panel/layout/controls-panel-section-group";
import { setToolcraftCanvasCenterResolver } from "@/toolcraft/runtime/state/canvas-reducer";

import { selectedSlideBaseFileName } from "../posta/export-all";
import { renderSlide } from "../posta/render-slide";
import {
  resolveLogo,
  resolveLogos,
  resolveFramedMedia,
  resolveSlideFonts,
  resolveVectorSources,
  resolveSlideMedia,
} from "../posta/slide-sources";
import { emptySlideLayout, readSlideLayout } from "../posta/layout";
import { postaTargets, readBrand, readDeck, readSelectedSlide, slideGap, slideStride, type PostaMediaAsset } from "../posta/slide-model";
import { returnToArchivedBuild } from "../posta/build-navigation";
import { installToolcraftArtifactSaver } from "@/toolcraft/runtime/export/artifact-download";
import { installToolcraftActionStartHook } from "@/toolcraft/runtime/react/controls-panel/actions/controls-panel-actions";
import { isToolcraftArtifactExportAction } from "@/toolcraft/runtime/schema/artifact-export-actions";
import { installToolcraftExportMenuDetail, installToolcraftExportMenuExtra } from "@/toolcraft/runtime/react/controls-panel/renderers/controls-panel-action-renderer";
import { changeExportFolder, exportFolderName, exportFolderSupported, loadExportFolder, prepareExportFolder, saveToExportFolder } from "./export-folder";
import { appSchema } from "./app-schema";
import { CanvasRulers } from "./CanvasRulers";
import { PostaCanvas } from "./PostaCanvas";
import { EditorHosts } from "./EditorHosts";
import { InsertControl } from "./InsertControl";
import { LayersControl } from "./LayersControl";
import { MovementControl } from "./MovementControl";
import { MediaControl } from "./MediaControl";
import {
  colorControlType,
  exportAllActionValue,
  layersControlType,
  gifExportActionValue,
  gifSettingsSection,
  insertControlType,
  mediaControlType,
  movementControlType,
  slidesControlType,
  typographyControlType,
} from "./posta-controls";
import { SlidesControl } from "./SlidesControl";
import { TypographyControl } from "./TypographyControl";
import { ColorControl } from "./ColorControl";
import { VersionMenu } from "./VersionMenu";
import { SaveStatus } from "./SaveStatus";
import { checkProjectImport } from "./project-transfer";
import { installToolcraftImportCheck } from "@/toolcraft/runtime/source-assets/source-asset-admission";
import safetyStyles from "./ProjectSafety.module.css";
import { postaPipeline } from "./posta-pipeline";
import "./panel-skin.css";
import "./chrome-skin.css";

returnToArchivedBuild();
installToolcraftImportCheck(checkProjectImport);

// Exports go into the folder the user picked (export-folder.ts): asked for in
// the click that starts an export, written once the file is ready.
void loadExportFolder();
installToolcraftArtifactSaver(saveToExportFolder);
installToolcraftExportMenuExtra(() => {
  if (!exportFolderSupported()) return null;
  const name = exportFolderName();
  return { label: name ? `Export folder: ${name}…` : "Choose export folder…", run: changeExportFolder };
});
// Under each export: what it saves. PNG and MP4 save the working slide.
installToolcraftExportMenuDetail((action, state) => {
  if (action.value === gifExportActionValue) return "All slides, one animated GIF";
  if (action.value === exportAllActionValue) return "Each slide as its own file, in a .zip";
  if (action.role !== "export-image" && action.role !== "export-video") return null;
  return `Slide ${(readSelectedSlide(state.values, state.mediaAssets as readonly PostaMediaAsset[])?.index ?? 0) + 1}`;
});
installToolcraftActionStartHook((action) => {
  if (isToolcraftArtifactExportAction(action) || action.value === exportAllActionValue || action.value === gifExportActionValue) prepareExportFolder();
});

// "Center canvas" fits the slide being worked on into the part of the screen
// the rulers, the floating controls panel and the toolbar leave free, and
// centers it there. Fitting is an explicit user action; startup, format and
// size changes preserve the zoom. Reads the viewport and panel
// size from the DOM; outside a browser it falls back to the old fixed
// allowance and keeps the zoom.
const controlsPanelAllowance = 320;
const rulerSize = 24;
const fitPadding = 32;
setToolcraftCanvasCenterResolver((state, request) => {
  const assets = state.mediaAssets as readonly PostaMediaAsset[];
  const count = readDeck(state.values, assets).slides.length;
  const { height, width } = state.canvas.size;
  // With several slides, Center canvas frames the slide being worked on;
  // a format or size change and a fresh workspace ask for the whole row.
  const wholeDeck = request.wholeDeck || count === 1;
  const index = wholeDeck ? 0 : (readSelectedSlide(state.values, assets)?.index ?? 0);
  const rowWidth = wholeDeck ? count * width + (count - 1) * slideGap(width) : width;
  // How far the framed area's center sits right of the row's center.
  const rowCenter = ((count - 1) * slideStride(width)) / 2;
  const shift = wholeDeck ? rowCenter : index * slideStride(width);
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
  // Free area: right of the left ruler, below the top ruler and version pill,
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

// The runtime's Settings, Image Export and Video Export sections and Posta's
// GIF settings show as one "Settings" section: Canvas settings, then Export
// settings with a dropdown that shows the chosen format's options.
setToolcraftControlsSectionGroups([{
  id: "settings",
  members: [
    { sectionId: "runtime.setup", subtitle: "Canvas settings" },
    {
      label: "Export format",
      options: [
        { label: "Image", sectionId: "runtime.image-export" },
        { label: "Video", sectionId: "runtime.video-export" },
        { label: "GIF", sectionId: gifSettingsSection.id },
      ],
      subtitle: "Export settings",
    },
  ],
  title: "Settings",
}]);

// The panel design gives Insert and Selection the question-mark circle;
// Slides keeps the section help icon it draws for it.
setControlSectionHelpIcon((title) => title === "Slides" ? panelIcons.sectionHelp : panelIcons.questionmarkCircle);


export const appComposition = composeToolcraftApp(appSchema, {
  // Panel footer: Export GIF saves the slides as one animated GIF; Export all
  // slides saves each slide as its own file, in one zip.
  actions: {
    onPanelAction: (context) => {
      // Loaded on first use, with their encoders (gifenc, zip), off the first load.
      if (context.action.value === gifExportActionValue) return import("./gif-export").then(({ exportDeckGif }) => exportDeckGif(context));
      if (context.action.value === exportAllActionValue) return import("./export-all").then(({ exportAllSlides }) => exportAllSlides(context));
      return undefined;
    },
  },
  // The version pill, plus the always-mounted media library and logo
  // placement (kept outside the canvas so its pointer handlers never see them).
  chrome: { topLeft: <><div className={safetyStyles.bar}><VersionMenu /><SaveStatus /></div><EditorHosts /></> },
  controls: {
    renderers: {
      [colorControlType]: ColorControl,
      [insertControlType]: InsertControl,
      [layersControlType]: LayersControl,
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
      // posta-02.png for slide 2: the same name Export all slides gives it.
      fileName: (state) => selectedSlideBaseFileName(state.values, state.mediaAssets as readonly PostaMediaAsset[]),
      renderFrame: async ({ context, frame, rendererPipeline, signal, state, timeSeconds }) => {
        const mediaAssets = state.mediaAssets as readonly PostaMediaAsset[];
        // Export saves the selected slide (the first one when nothing is selected).
        const slide = readSelectedSlide(state.values, mediaAssets);
        const layout = slide ? readSlideLayout(state.values[postaTargets.layout], slide.id) : emptySlideLayout;
        const [, logo, logos, media, framedMedia, vectorSources] = await Promise.all([
          resolveSlideFonts(mediaAssets, layout),
          slide?.settings.logo ? resolveLogo(mediaAssets) : null,
          resolveLogos(mediaAssets, layout),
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
            logos,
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
      return [{ ...artboard, width: count * artboard.width + (count - 1) * slideGap(artboard.width) }];
    },
  },
});
