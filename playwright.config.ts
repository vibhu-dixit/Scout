import { defineConfig } from "playwright/test"
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  timeout: 90000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3000", launchOptions: { executablePath: process.env.SCOUT_BROWSER } },
  webServer: process.env.SCOUT_REUSE_SERVER ? undefined : {
    command: "bun run dev:local",
    url: "http://127.0.0.1:3000",
    timeout: 120000,
    env: { SCOUT_SECRET: "scout-local-test-only", SCOUT_DATA: ".scout/test-" + crypto.randomUUID(), SCOUT_PACE_MS: "200" },
  },
})
