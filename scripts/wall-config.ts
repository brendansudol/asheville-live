import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { loadWall } from "../src/data/config";
import { roadRows } from "../src/data/catalog";

function main() {
  const wall = loadWall(process.env);
  if (process.argv.includes("--pack")) {
    if (process.stdout.isTTY) throw new Error("Use a private pipe to a secret manager.");
    const file = process.env.AVL_WALL_CONFIG_FILE;
    if (!file || wall.demo) throw new Error("Set AVL_WALL_CONFIG_FILE to a validated input.");
    const data = JSON.stringify(JSON.parse(readFileSync(file, "utf8")));
    const output = "gz:" + gzipSync(data, { level: 9 }).toString("base64");
    const unpacked = loadWall({ AVL_WALL_CONFIG: output });
    if (JSON.stringify(unpacked) !== JSON.stringify(wall))
      throw new Error("Configuration changed during packing.");
    process.stdout.write(output);
    return;
  }
  console.log(wall.demo ? "Illustrated demo" : "Configured wall", {
    cameras: wall.cameras.length,
    trafficPreset: wall.traffic.length,
    driveNC: roadRows(wall).length,
    players: wall.cameras.filter((c) => c.feed.kind === "player").length,
  });
}
try {
  main();
} catch (error) {
  console.error(
    error instanceof Error && !("code" in error) && !(error instanceof SyntaxError)
      ? error.message
      : "Could not read the wall configuration.",
  );
  process.exitCode = 1;
}
