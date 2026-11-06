import {
  defineToolcraft,
  imageExportModule,
  mediaSourceModule,
  timelineModule,
  videoExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { displayVersion, latestPostaVersion } from "../posta/versions";
import { appIdentity } from "./app-identity";
import { gifActionSection, gifSettingsSection, insertSection, selectionSection, slidesSection } from "./posta-controls";

export const appSchema = defineToolcraft({
  defaults: appDefaults,
  base: {
    canvas: {
      draggable: true,
      enabled: true,
      // A new workspace starts on Reel (9:16, see slideFormats in slide-model.ts).
      size: { height: 1920, unit: "px", width: 1080 },
      sizing: { mode: "editable-output" },
      upload: false,
    },
    identity: appIdentity,
    // Keep existing text colors and legacy logo placement in saved workspaces
    // and settings files even though their old panel controls are gone.
    persistence: { additionalValueTargets: ["colors.light", "colors.dark", "colors.accent", "logo.anchor", "logo.width"] },
    settingsTransfer: { enabled: false, additionalValueTargets: ["colors.light", "colors.dark", "colors.accent", "logo.anchor", "logo.width"] },
    panels: {
      controls: {
        sections: [slidesSection, insertSection, selectionSection, gifSettingsSection, gifActionSection],
        // The one place the app names its version: "Posta v1.0".
        title: `Posta v${displayVersion(latestPostaVersion)}`,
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
