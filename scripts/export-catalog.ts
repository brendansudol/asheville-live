import { readFile, writeFile, realpath } from "node:fs/promises";
import { isAbsolute, dirname, basename, relative, sep, join } from "node:path";
import { GET } from "../src/app/api/cameras/route";
import { settings } from "../src/data";
import { registerWall } from "../src/data/runtime";

// Produce the exact same metadata as /api/cameras, without opening any players.
async function main() {
  const check = process.argv.includes("--check");
  const flag = process.argv.indexOf("--output");
  const output = flag === -1 ? undefined : process.argv[flag + 1];
  let file = "docs/sample-cameras.geojson";
  if (!settings.demo || flag !== -1) {
    if (!output || !isAbsolute(output) || !output.endsWith(".geojson")) {
      throw new Error("Use --output with an absolute .geojson path outside the checkout.");
    }
    file = join(await realpath(dirname(output)), basename(output));
    const rel = relative(await realpath(process.cwd()), file);
    if (!isAbsolute(rel) && !rel.startsWith(".." + sep))
      throw new Error("Choose a location outside the checkout.");
  }
  registerWall(settings);
  process.env.NEXT_PUBLIC_ROAD_WALL = "1";
  const body = await GET().text();
  if (check) {
    if (body !== (await readFile(file, "utf8")))
      throw new Error("GeoJSON differs from the current directory.");
    console.log("GeoJSON matches all", settings.cameras.length, "cameras.");
    return;
  }
  await writeFile(file, body, { mode: 0o600, flag: output ? "wx" : "w" });
  console.log("Exported", settings.cameras.length, "cameras.");
}
void main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
