// Captures screenshots and a video for the Posta case study (capture.spec.ts).
// Runs against the dev server already on :3002 (npm run dev).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  outputDir: process.env.CAPTURE_OUT ? `${process.env.CAPTURE_OUT}/results` : "test-results/case-study",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 } } }],
  reporter: "list",
  testDir: ".",
  timeout: 180_000,
  use: { baseURL: "http://localhost:3002" },
  workers: 1,
});
