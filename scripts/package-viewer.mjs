// Build a small portable version of the same foreground viewer. The runtime
// includes Playwright's redistributable client and notices, never Chrome.
import { build } from "esbuild";
import { mkdir, writeFile, cp, chmod, readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
const require = createRequire(import.meta.url);
const target = resolve("dist/Asheville Live");
const runtime = resolve(target, "runtime");
await mkdir(target, { recursive: true });
if ((await readdir(target)).includes(".local"))
  throw new Error("Move the previously used viewer outside dist before packaging.");
await mkdir(runtime, { recursive: true });
await cp("LICENSE", resolve(target, "LICENSE"));
await cp("node_modules/zod/LICENSE", resolve(runtime, "Zod-LICENSE"));
await build({
  entryPoints: { viewer: "scripts/window.ts", check: "scripts/check-window.ts" },
  outdir: runtime,
  outExtension: { ".js": ".cjs" },
  platform: "node",
  format: "cjs",
  target: "node22",
  bundle: true,
  define: { "process.env.AVL_VIEWER_ONLY": '"1"' },
  plugins: [
    {
      name: "foreground-only",
      setup(builder) {
        builder.onResolve({ filter: /^playwright$/ }, () => ({
          path: "./playwright-core",
          external: true,
        }));
        builder.onResolve({ filter: /^next$/ }, () => ({ path: "next", namespace: "local-only" }));
        builder.onLoad({ filter: /.*/, namespace: "local-only" }, () => ({
          contents: 'throw new Error("Only hosted viewing is included.");',
        }));
      },
    },
  ],
});
const project = require.resolve("playwright/package.json");
const core = dirname(createRequire(project).resolve("playwright-core/package.json"));
await cp(core, resolve(runtime, "playwright-core"), { recursive: true });
const base = await readFile("Start Asheville Live.command", "utf8");
const check = base
  .slice(base.indexOf("function asheville_has_node()"), base.indexOf("if [[ ! -x node_modules"))
  .replace("command -v npm >/dev/null && ", "")
  .replace(" with npm, then", ", then");
for (const [title, arg] of [
  ["Open Hosted Wall", "--hosted"],
  ["Change Site", "--configure"],
]) {
  const file = resolve(target, title + ".command");
  await writeFile(
    file,
    [
      "#!/bin/zsh",
      "set -e",
      'cd "${0:A:h}"',
      check,
      'echo "Close the wall to finish. Keep this Terminal window open while viewing."',
      "exec node runtime/viewer.cjs " + arg + ' "$@"',
      "",
    ].join("\n"),
  );
  await chmod(file, 0o755);
}
const shortcut = "Start Traffic Wall.command";
await cp(shortcut, resolve(target, shortcut));
await chmod(resolve(target, shortcut), 0o755);
await writeFile(
  resolve(target, "Read me.txt"),
  `Asheville Live  /  Hosted viewer

This folder opens an existing Asheville Live deployment. It does not host a site.
Use a current Google Chrome and Node.js 22.14 or newer. No npm install, build,
extension or browser setting change is required. Keep this folder together.

1. Double-click Start Traffic Wall.command for the traffic preset
   or Open Hosted Wall.command for the entire directory on a Mac.
2. At the first prompt enter the final HTTPS home address of your deployment.
   Omit query strings, share tokens and passwords. Sign in in the viewer if needed.
3. Clear Selected cameras to see the full directory. Close the wall to quit.
   Use Change Site.command to choose a different deployment.

The viewer runs in a single temporary Chrome profile. It can operate the visible
official DriveNC map controls and compatible scenic Play buttons. It never saves
provider sessions. The .local folder keeps the deployment address, recent
start times and wall preferences. The site's address is saved only after
the viewer connects to a compatible wall.

For local controls, set AVL_WALL_CONFIG_FILE to the absolute path of your
matching private directory in a terminal. Keep the file outside this folder.
For example, run
node runtime/viewer.cjs --site https://wall.example.org --view "category=Traffic"

Replace the example numbers below with IDs from that directory for a one-time test.
node runtime/check.cjs --site https://wall.example.org nc-64001 nc-64002

The runtime includes Playwright Core under the Apache 2.0 license. See
runtime/playwright-core/LICENSE, NOTICE and ThirdPartyNotices.txt.
Zod is included under the MIT license in runtime/Zod-LICENSE.
The launcher source is in the main project under scripts/.
`,
);
console.log("Built " + target);
