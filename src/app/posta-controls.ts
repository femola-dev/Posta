import { defineToolcraftCustomControlType } from "@/toolcraft/runtime";

// Posta's controls panel sections. Toolcraft's schema checker statically
// re-expands these definitions, so they are written as plain literals (no
// helper calls or spreads). app-schema.test.ts checks that every Posta target
// is declared.

// Posta's own panel controls. The panel reads top to bottom: Slides (the
// deck), Insert (everything you can add, including the Brand popover with
// the logo and font files) and Selection (whatever is selected: its position
// and size, its own controls, then its color). Sections opt out of the header
// Reset: they edit whole-deck values, so a section reset would wipe every
// slide. Font files are an upload slot with no control of their own, like
// slide media; the logo's slot is a hidden file drop in Insert.
export const slidesControlType = defineToolcraftCustomControlType("postaSlides");
export const insertControlType = defineToolcraftCustomControlType("postaInsert");
// Selection: MovementControl.tsx (title, position & size, or the slide),
// TypographyControl.tsx, MediaControl.tsx and ColorControl.tsx. Each renders
// only for the kinds of selection it edits.
export const movementControlType = defineToolcraftCustomControlType("postaMovement");
export const typographyControlType = defineToolcraftCustomControlType("postaTypography");
export const mediaControlType = defineToolcraftCustomControlType("postaMedia");
export const colorControlType = defineToolcraftCustomControlType("postaColor");
// The selected slide's layer list (LayersControl.tsx).
export const layersControlType = defineToolcraftCustomControlType("postaLayers");

export const slidesSection = {
  controls: {
    deck: {
      applicability: {
        mode: "always",
      },
      defaultValue: null,
      keyframeable: false,
      label: false,
      target: "slides.deck",
      type: slidesControlType,
    },
    guides: {
      applicability: {
        mode: "always",
      },
      defaultValue: true,
      description: "Editor-only overlays: the 3:4 profile-grid crop for carousels, or the areas Instagram's buttons cover on stories and reels. Never exported.",
      keyframeable: false,
      label: "Instagram guides",
      target: "slides.guides",
      type: "switch",
      performanceReason: "Draws or removes the editor-only guide overlay.",
      performanceRole: "responsiveness",
    },
    snap: {
      applicability: {
        mode: "always",
      },
      defaultValue: true,
      description: "While dragging, elements snap to the slide's edges, center and safe margins and to each other, with guides. Hold Cmd (Ctrl) to drag freely. Arrow keys nudge 1 px, 10 px with Shift.",
      keyframeable: false,
      label: "Snapping",
      target: "editor.snap",
      type: "switch",
      performanceReason: "Only changes how drags on the canvas land.",
      performanceRole: "responsiveness",
    },
  },
  description: "Pick Reel, Story or Carousel to size every slide for Instagram, then choose how many slides. Click a slide on the canvas to select it.",
  id: "slides",
  resettable: false,
  title: "Slides",
} as const;

export const insertSection = {
  controls: {
    insert: { applicability: { mode: "always" }, defaultValue: null, keyframeable: false, label: false, target: "editor.shapes", type: insertControlType },
    // The logo files' upload slot, declared so the media module knows logos
    // are files. It never shows: Insert > Brand uploads and removes logos
    // (BrandKit.tsx).
    logoFile: {
      accept: ".svg,.png,.webp,image/svg+xml,image/png,image/webp",
      applicability: {
        all: [{ equals: "posta:never", target: "editor.shapes" }],
        mode: "conditional",
      },
      assetKind: "file",
      defaultValue: [],
      label: "Logo files",
      // Any number of brand logos; each placed logo names its file.
      multiple: true,
      target: "logo.file",
      type: "fileDrop",
      performanceReason: "Decodes one logo image.",
      performanceRole: "responsiveness",
    },
  },
  description: "Add text, photos and videos, shapes or icons to the selected slide. Brand holds your logo and font files.",
  id: "insert",
  // One section, even though the (hidden) file drop is a standalone control.
  layout: "standalone",
  // Always open: Insert is where every slide starts.
  collapsible: false,
  resettable: false,
  title: "Insert",
} as const;

export const selectionSection = {
  controls: {
    selection: {
      applicability: {
        mode: "always",
      },
      defaultValue: null,
      keyframeable: false,
      label: false,
      target: "editor.selection",
      type: movementControlType,
    },
    text: {
      applicability: {
        mode: "always",
      },
      defaultValue: {},
      keyframeable: false,
      label: false,
      target: "slides.layout",
      type: typographyControlType,
    },
    media: {
      applicability: {
        mode: "always",
      },
      defaultValue: null,
      keyframeable: false,
      label: false,
      target: "editor.media",
      type: mediaControlType,
    },
    color: { applicability: { mode: "always" }, defaultValue: null, keyframeable: false, label: false, target: "editor.color", type: colorControlType },
    layers: { applicability: { mode: "always" }, defaultValue: null, keyframeable: false, label: false, target: "editor.layers", type: layersControlType },
  },
  description: "Edits what is selected on the canvas: its position and size, its own settings, then its color. Delete removes it.",
  id: "selection",
  resettable: false,
  title: "Selection",
} as const;

// GIF export: every slide on the canvas, in order, as one animated GIF (a
// carousel preview to share anywhere). Shown as "GIF settings" inside the
// Settings section (app-composition.tsx groups it with the runtime's Canvas,
// Image and Video settings); the Export GIF button sits in the panel footer
// beside Export PNG, Export MP4 and Export all slides (gif-export.ts runs it).
export const gifExportActionValue = "posta.export-gif";

export const gifSettingsSection = {
  controls: {
    seconds: {
      applicability: { mode: "always" },
      defaultValue: 2,
      editableRange: { hardMax: 30, hardMin: 0.1 },
      label: "Seconds per slide",
      max: 6,
      min: 0.5,
      performanceReason: "Sets each GIF frame's delay; nothing is redrawn.",
      performanceRole: "responsiveness",
      sliderValueKind: "continuous",
      step: 0.5,
      target: "export.gif.seconds",
      type: "slider",
    },
    width: {
      applicability: { mode: "always" },
      defaultValue: "720",
      label: "Width",
      options: [
        { label: "1080 px", value: "1080" },
        { label: "720 px", value: "720" },
        { label: "540 px", value: "540" },
      ],
      performanceReason: "Sets the GIF's pixel size, and with it the export time and file size.",
      performanceRole: "workload",
      target: "export.gif.width",
      type: "select",
    },
    loop: {
      applicability: { mode: "always" },
      defaultValue: true,
      label: "Loop forever",
      performanceReason: "Writes the GIF's loop flag only.",
      performanceRole: "responsiveness",
      target: "export.gif.loop",
      type: "switch",
    },
  },
  description: "Export GIF saves every slide on the canvas, in order, as one animated GIF.",
  id: "gif-export",
  title: "GIF settings",
} as const;

// Export all slides: every slide, in order, one file each (MP4 for slides
// with video, PNG for the rest), in one zip (export-all.ts runs it). It is the
// footer's main button; Export PNG / MP4 save only the selected slide.
export const exportAllActionValue = "posta.export-all";

// Only footer actions: kept apart so the settings section keeps its id.
export const gifActionSection = {
  controls: {
    exportGif: {
      actions: [
        { icon: "export", label: "Export GIF", value: gifExportActionValue, variant: "outline" },
        { icon: "export", label: "Export all slides", value: exportAllActionValue },
      ],
      applicability: { mode: "always" },
      defaultValue: null,
      label: false,
      target: "export.gif.action",
      type: "panelActions",
    },
  },
  id: "gif-export-action",
} as const;
