import { testWall } from "./fixtures";
import { packed } from "./server";
import { createRecord } from "../scripts/family/credentials";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
async function check() {
  const password = randomBytes(26).toString("base64url");
  const env = {
    ...process.env,
    AVL_WALL_CONFIG: packed(testWall),
    AVL_FAMILY_ACCESS: await createRecord(password),
    TEST_WALL_PASSWORD: password,
  };
  // Only pass the three synthetic settings to the container, by name.
  execFileSync(
    "docker",
    [
      "run",
      "--pull=never",
      "--rm",
      "--network=none",
      "--init",
      "-i",
      "-e",
      "AVL_WALL_CONFIG",
      "-e",
      "AVL_FAMILY_ACCESS",
      "-e",
      "TEST_WALL_PASSWORD",
      process.env.WALL_TEST_IMAGE || "asheville-wall:local",
      "node",
      "--input-type=module",
      "-",
    ],
    {
      env,
      input: readFileSync("tests/container-browser.mjs"),
      stdio: ["pipe", "inherit", "inherit"],
      timeout: 85000,
    },
  );
}
void check().catch(() => {
  console.error("Container test failed");
  process.exitCode = 1;
});
