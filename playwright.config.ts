import { defineConfig, devices } from "@playwright/test";

// Plain Playwright setup for Posta's browser tests (e2e/*.spec.ts). Uses its
// own port so it never collides with `npm run dev` on 3002.
const port = Number(process.env.POSTA_TEST_PORT ?? 3012);

export default defineConfig({
  fullyParallel: false,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  reporter: "list",
  testDir: "e2e",
  // e2e/live runs against the deployed site: `npm run test:live`.
  testIgnore: "live/**",
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${port} --strictPort`,
    reuseExistingServer: false,
    timeout: 120_000,
    url: `http://localhost:${port}`,
  },
  workers: 1,
});
