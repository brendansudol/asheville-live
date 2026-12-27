import { defineConfig } from "@playwright/test";
import { testWall } from "./tests/fixtures";
const baseURL = "http://127.0.0.1:3117";
export default defineConfig({
  testDir: "./tests",
  testMatch: /demo\.browser\.ts$/,
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1380, height: 870 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  // Supplying a catalog must not turn plain Next into an unprotected wall.
  webServer: {
    command: "npm run start:web -- -p 3117",
    url: baseURL,
    reuseExistingServer: false,
    env: { AVL_WALL_CONFIG: JSON.stringify(testWall), AVL_WALL_CONFIG_FILE: "" },
  },
});
