import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { illustratedPreview } from "../lib/bindings";

// npm's prebuild step. Only generated illustrations may live in this directory.
const output = join(process.cwd(), "public", "illustrations");
const marker = ".sample-gallery";
async function prepare() {
  const preview = illustratedPreview(process.env);
  for (const path of [join(process.cwd(), "public"), output]) {
    if (existsSync(path) && !lstatSync(path).isDirectory())
      throw Error("The illustration output must be a local directory.");
  }
  if (existsSync(output)) {
    const entries = readdirSync(output);
    if (
      entries.length &&
      (!entries.includes(marker) ||
        entries.some(
          (name) =>
            name !== marker &&
            name !== "status.json" &&
            !/^[a-z-]+-\d+\.webp$/.test(name),
        ))
    )
      throw Error("Unexpected files in the sample directory.");
    for (const name of entries) unlinkSync(join(output, name));
  }
  if (!preview) return;
  const { renderExample } = await import("./render");
  const { sample, pictures } = await renderExample();
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, marker), "");
  for (const [name, bytes] of pictures)
    writeFileSync(join(output, name), bytes);
  writeFileSync(join(output, "status.json"), JSON.stringify(sample));
  console.log("Generated", pictures.size, "illustrations for review.");
}
void prepare().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
