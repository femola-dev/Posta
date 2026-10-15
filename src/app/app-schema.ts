import {
  defineToolcraft,
  imageExportModule,
  mediaSourceModule,
  timelineModule,
  videoExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity } from "./app-identity";
import { gifActionSection, gifSettingsSection, insertSection, selectionSection, slidesSection } from "./posta-controls";

export const appSchema = defineToolcraft({
  defaults: appDefaults,
  base: {
    canvas: {
      draggable: true,
      enabled: true,
      renderScale: true,
      // Instagram's recommended 4:5 portrait feed slide.
      size: { height: 1350, unit: "px", width: 1080 },
      sizing: { mode: "editable-output" },
      upload: false,
    },
    identity: appIdentity,
    // Keep existing text colors and legacy logo placement in saved workspaces
    // and settings files even though their old panel controls are gone.
    persistence: { additionalValueTargets: ["colors.light", "colors.dark", "colors.accent", "logo.anchor", "logo.width"] },
    settingsTransfer: { additionalValueTargets: ["colors.light", "colors.dark", "colors.accent", "logo.anchor", "logo.width"] },
    panels: {
      controls: {
        sections: [slidesSection, insertSection, selectionSection, gifSettingsSection, gifActionSection],
        // The version shows in the top-left version menu (VersionMenu.tsx).
        title: "Posta",
      },
    },
    toolbar: {
      history: true,
      radar: true,
      theme: true,
      zoom: true,
    },
  },
  modules: [
    mediaSourceModule(),
    timelineModule({ defaultDurationSeconds: 8, mode: "playback" }),
    imageExportModule(),
    videoExportModule(),
  ],
});
