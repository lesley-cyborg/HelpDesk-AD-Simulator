import { defineConfig, devices } from "@playwright/test";

// No Node globals here (web tsconfig is browser-only). CI-specific tweaks can be
// added later. webServer boots API + web before e2e (run in a later part once
// the server exists). /api/health is added with the server.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @hds/server start",
      url: "http://127.0.0.1:3001/api/health",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "pnpm --filter @hds/web dev",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});