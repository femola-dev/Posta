import { defineConfig, devices } from "@playwright/test";

// `npm run test:live`: a smoke test of the deployed site (no local server),
// in the installed Google Chrome. POSTA_LIVE_URL overrides the address.
export default defineConfig({
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  reporter: "list",
  testDir: "e2e/live",
  timeout: 180_000,
  use: { baseURL: process.env.POSTA_LIVE_URL ?? "https://posta.madebymoro.com", trace: "retain-on-failure" },
  workers: 1,
});
