import { defineConfig, devices } from "@playwright/test";
import { CAMERA, point } from "./tests/e2e/camera";
import { walletEnv } from "./tests/e2e/wallets";

point(""); // the file has to exist when the browser starts

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // one shared local database
  reporter: "list",
  // CHROMIUM_PATH: use a browser already on the machine instead of `npx playwright install`.
  use: { ...devices["Pixel 7"], launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${CAMERA}`] }, baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  webServer: { command: "npm start", env: walletEnv(), url: "http://localhost:3000/login", reuseExistingServer: !process.env.CI },
});
