import { defineToolcraftCustomControlType } from "@/toolcraft/runtime";

// Posta's controls panel sections. Toolcraft's schema checker statically
// re-expands these definitions, so they are written as plain literals (no
// helper calls or spreads). app-schema.test.ts checks that every Posta target
// is declared.

// Posta's own panel controls (SlidesControl.tsx, MediaControl.tsx,
// MovementControl.tsx, TypographyControl.tsx).
export const slidesControlType = defineToolcraftCustomControlType("postaSlides");
export const mediaControlType = defineToolcraftCustomControlType("postaMedia");
export const movementControlType = defineToolcraftCustomControlType("postaMovement");
export const typographyControlType = defineToolcraftCustomControlType("postaTypography");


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
  },
  description: "Pick Reel, Story or Carousel to size every slide for Instagram, then choose how many slides. Click a slide on the canvas to select it.",
  id: "slides",
  title: "Slides",
} as const;

export const movementSection = {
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
  },
  description: "Positions whatever is selected on the slide: the photo, the video or a text box. You can also drag it on the slide.",
  id: "movement",
  title: "Movement",
} as const;

export const mediaSection = {
  controls: {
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
  },
  description: "The photo or video on the selected slide, and how it sits in the frame.",
  id: "media",
  title: "Media",
} as const;

export const typographySection = {
  controls: {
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
  },
  description: "Upload font files and style text boxes. Picking a font adds a text box; double-click a text box on the slide to type.",
  id: "typography",
  title: "Typography",
} as const;

export const colorsSection = {
  controls: {
    light: {
      applicability: {
        mode: "always",
      },
      defaultValue: "#FFFFFF",
      keyframeable: false,
      label: "Light",
      target: "colors.light",
      type: "color",
      performanceReason: "Recolors text that uses this brand color.",
      performanceRole: "responsiveness",
    },
    dark: {
      applicability: {
        mode: "always",
      },
      defaultValue: "#111111",
      keyframeable: false,
      label: "Dark",
      target: "colors.dark",
      type: "color",
      performanceReason: "Recolors text that uses this brand color.",
      performanceRole: "responsiveness",
    },
    accent: {
      applicability: {
        mode: "always",
      },
      defaultValue: "#FF5A36",
      keyframeable: false,
      label: "Accent",
      target: "colors.accent",
      type: "color",
      performanceReason: "Recolors text that uses this brand color.",
      performanceRole: "responsiveness",
    },
  },
  description: "Slides pick Light, Dark or Accent for their text, so editing a color here updates every slide.",
  id: "colors",
  title: "Brand colors",
} as const;

export const logoSection = {
  controls: {
    file: {
      accept: ".svg,.png,.webp,image/svg+xml,image/png,image/webp",
      applicability: {
        mode: "always",
      },
      assetKind: "file",
      defaultValue: null,
      description: "SVG stays sharp at any size. PNG works too; keep it transparent.",
      label: "Logo file",
      multiple: false,
      target: "logo.file",
      type: "fileDrop",
      performanceReason: "Decodes one logo image.",
      performanceRole: "responsiveness",
    },
    anchor: {
      applicability: {
        mode: "always",
      },
      defaultValue: "top-right",
      keyframeable: false,
      label: "Placement",
      target: "logo.anchor",
      type: "anchorGrid",
      performanceReason: "Moves the logo to another anchor.",
      performanceRole: "responsiveness",
    },
  },
  id: "logo",
  title: "Logo",
} as const;

export const logoSizeSection = {
  controls: {
    width: {
      applicability: {
        mode: "always",
      },
      defaultValue: 18,
      keyframeable: false,
      label: "Size",
      max: 60,
      min: 4,
      sliderValueKind: "continuous",
      step: 1,
      target: "logo.width",
      type: "slider",
      unit: "%",
      performanceReason: "Rescales the logo.",
      performanceRole: "responsiveness",
    },
  },
  id: "logo-size",
  title: "Logo size",
} as const;
