import { cameras, settings } from "../src/data";
import { getFrame } from "../src/lib/frames";
import { miles } from "../src/lib/model";

if (settings.demo) {
  console.info("Illustrated demo. There are no live sources to check.");
  process.exit(0);
}
const selection = new Set(process.argv.slice(2));
const queue = cameras.filter(
  (c) => c.feed.kind !== "external" && !!c.feed.frame && (!selection.size || selection.has(c.id)),
);
const total = queue.length;
let failures = 0,
  old = 0;
async function run() {
  while (queue.length) {
    const c = queue.shift()!;
    if (c.feed.kind === "external") continue;
    try {
      const { modified, buffer } = await getFrame(c);
      const age = modified === null ? null : Math.round((Date.now() - modified) / 1000);
      const stale = age !== null && age > Math.max(c.feed.refresh * 3, 600);
      if (stale) old++;
      console.log(
        stale ? "STALE" : "OK",
        c.id,
        c.name,
        Math.round(buffer.length / 1024) + "KB",
        age === null ? "age unknown" : age + "s",
      );
    } catch (e) {
      console.log("FAIL", c.id, c.name, e instanceof Error ? e.message : "unknown");
      failures++;
    }
  }
}
async function main() {
  await Promise.all(Array.from({ length: 4 }, run));
  console.log({
    total,
    failures,
    old,
    external: cameras.filter((c) => c.feed.kind === "external").length,
    farthestMiles: Math.ceil(Math.max(...cameras.map((c) => miles(c.coords)))),
  });
  if (failures || !total) process.exitCode = 1;
}
void main();
