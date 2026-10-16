import { defineConfig, devices } from "@playwright/test";

import base from "./playwright.config";

// The same browser tests in WebKit, Safari's engine: `npm run test:e2e:safari`.
// (Chrome, Brave, Edge, Dia and Arc share Chromium, which `npm run test:e2e` covers.)
export default defineConfig({
  ...base,
  projects: [{ name: "safari", use: { ...devices["Desktop Safari"] } }],
});
