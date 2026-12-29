import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

test("both apps use the Node major selected for local development and CI", () => {
  const version = readFileSync(".tool-versions", "utf8").match(/^node (\d+)$/m)?.[1];
  assert.equal(version, process.versions.node.split(".")[0]);
  for (const file of ["package.json", "week/package.json"]) {
    const { engines } = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(engines.node, version + ".x");
  }
});

test("Git builds retain revision metadata outside the container", () => {
  for (const file of [".vercelignore", "week/.vercelignore"]) {
    // Removing .git here turns git diff into a filesystem comparison.
    assert.doesNotMatch(readFileSync(file, "utf8"), /^\s*(?:\*\*\/|\/)?\.git(?:\/.*|\*+)?\s*$/m);
  }
  const rules = readFileSync(".dockerignore", "utf8").trim().split(/\r?\n/);
  assert.equal(rules[0], "*");
  assert.ok(rules.every((line) => !/^!\s*\/?\.git(?:$|\/)/.test(line)));
});

// Vercel runs each ignoreCommand from its project root. 0 skips, 1 builds.
test("each Vercel project compares its inputs to the last successful deployment", (t) => {
  const root = mkdtempSync(join(tmpdir(), "wall-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.email", "tests@localhost");
  git("config", "user.name", "Tests");
  const commit = (...files: string[]) => {
    for (const file of files) {
      const path = join(root, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, file);
    }
    git("add", ".");
    git("commit", "-qm", "Illustration");
    return git("rev-parse", "HEAD");
  };
  function decisions(previous: string, target = "production") {
    return [".", "week"].map((folder) => {
      const config = JSON.parse(readFileSync(join(folder, "vercel.json"), "utf8"));
      assert.ok(config.ignoreCommand.length <= 256, "Vercel limits ignoreCommand to 256 characters");
      const result = spawnSync("sh", ["-c", config.ignoreCommand], {
        cwd: join(root, folder),
        env: { ...env, VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_ENV: target },
      });
      assert.ok(result.status === 0 || result.status === 1);
      return result.status;
    });
  }
  const base = commit("README.md", "week/README.md");
  assert.deepEqual(decisions(""), [1, 1]);
  assert.deepEqual(decisions("0".repeat(40)), [1, 1]);
  const docs = commit("docs/hosting.md", "tests/map.ts", "week/tests/timeline.ts");
  assert.deepEqual(decisions(base), [0, 0]);
  const gallery = commit("week/app/page.tsx", "week/package-lock.json");
  assert.deepEqual(decisions(docs), [0, 1]);
  const wall = commit("src/app/page.tsx", "scripts/family/server.ts");
  assert.deepEqual(decisions(gallery), [1, 0]);
  assert.deepEqual(decisions(base), [1, 1]);
  const traffic = commit("scripts/traffic/controls.ts");
  assert.deepEqual(decisions(wall), [1, 0]);
  assert.deepEqual(decisions(wall, "preview"), [1, 0]);
  commit("src/lib/scene.ts");
  assert.deepEqual(decisions(traffic), [1, 0]);
  assert.deepEqual(decisions(traffic, "preview"), [1, 1]);
});
