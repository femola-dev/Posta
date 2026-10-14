import { defineToolcraftCustomControlType } from "@/toolcraft/runtime";

// Posta's controls panel sections. Toolcraft's schema checker statically
// re-expands these definitions, so they are written as plain literals (no
// helper calls or spreads). app-schema.test.ts checks that every Posta target
// is declared.

// Posta's own panel controls. The panel reads top to bottom: Slides (the
// deck), Insert (everything you can add), Selection (whatever is selected:
// its position and size, its own controls, then its color) and Brand (logo
// and font files). Sections opt out of the header Reset: they edit whole-deck
// values, so a section reset would wipe every slide.
export const slidesControlType = defineToolcraftCustomControlType("postaSlides");
export const insertControlType = defineToolcraftCustomControlType("postaInsert");
// Selection: MovementControl.tsx (title, position & size, or the slide),
// TypographyControl.tsx, MediaControl.tsx and ColorControl.tsx. Each renders
// only for the kinds of selection it edits.
export const movementControlType = defineToolcraftCustomControlType("postaMovement");
export const typographyControlType = defineToolcraftCustomControlType("postaTypography");
export const mediaControlType = defineToolcraftCustomControlType("postaMedia");
export const colorControlType = defineToolcraftCustomControlType("postaColor");
// Brand: LogoControl.tsx and FontsControl.tsx.
export const logoControlType = defineToolcraftCustomControlType("postaLogo");
export const fontsControlType = defineToolcraftCustomControlType("postaFonts");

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
  resettable: false,
  title: "Slides",
} as const;

export const insertSection = {
  controls: {
    insert: { applicability: { mode: "always" }, defaultValue: null, keyframeable: false, label: false, target: "editor.shapes", type: insertControlType },
  },
  description: "Add text, photos and videos, your logo, shapes or icons to the selected slide.",
  id: "insert",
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
  },
  description: "Edits what is selected on the canvas: its position and size, its own settings, then its color. Delete removes it.",
  id: "selection",
  resettable: false,
  title: "Selection",
} as const;

export const logoSection = {
  controls: {
    transform: {
      applicability: { mode: "always" },
      defaultValue: 18,
      keyframeable: false,
      label: false,
      target: "logo.width",
      type: logoControlType,
    },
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
    fonts: { applicability: { mode: "always" }, defaultValue: null, keyframeable: false, label: false, target: "editor.fonts", type: fontsControlType },
  },
  description: "Your brand kit: the logo file and font files, shared by every slide.",
  id: "brand",
  // One section, even though the file drop is a standalone control.
  layout: "standalone",
  resettable: false,
  title: "Brand",
} as const;
