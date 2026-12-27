import { testWall } from "./tests/fixtures";
import { defineConfig } from "@playwright/test";
const baseURL = process.env.BASE_URL || "http://127.0.0.1:3107";
export default defineConfig({
  testDir: "./tests",
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL,
    viewport: { width: 1380, height: 870 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm run start:helper -- -p 3107",
        env: {
          AVL_WALL_CONFIG_FILE: "",
          AVL_WALL_CONFIG: JSON.stringify(testWall),
          ASHEVILLE_VIDEO: "0",
        },
        url: baseURL,
        reuseExistingServer: false,
      },
});
