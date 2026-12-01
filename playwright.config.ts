import { defineConfig, devices } from "@playwright/test";

// End-to-end smoke tests against the production build (`npm run build` first):
// the pages load, the scene's canvas is there, the controls work by keyboard,
// and the files for search engines and agents answer. Unit tests are Vitest.

const PORT = 3200;

export default defineConfig({
  testDir: "e2e",
  // *.e2e.ts, so Vitest (which takes *.test.ts and *.spec.ts) leaves them alone.
  testMatch: "**/*.e2e.ts",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The scene keeps still, and its first run stays light.
    reducedMotion: "reduce",
    timezoneId: "Europe/Rome",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
