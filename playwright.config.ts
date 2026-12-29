import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // one shared local database
  reporter: "list",
  // CHROMIUM_PATH: use a browser already on the machine instead of `npx playwright install`.
  use: { ...devices["Pixel 7"], launchOptions: { executablePath: process.env.CHROMIUM_PATH }, baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  webServer: { command: "npm start", url: "http://localhost:3000/login", reuseExistingServer: !process.env.CI },
});
