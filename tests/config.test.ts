import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
import { loadWall, validateWall } from "../src/data/config";
import { browserDirectory, demo, roadRows } from "../src/data/catalog";
import { createDirectory, initialFilters } from "../src/lib/directory";
import { withSharing } from "../src/lib/sharing";
import { activeWall } from "../src/data/runtime";
import { scene } from "../src/lib/scene";
import { testWall } from "./fixtures";

test("no settings give a complete illustrated example with no remote media", () => {
  assert.equal(activeWall(), demo);
  assert.equal(loadWall({}), demo);
  assert.equal(demo.cameras.length, 16);
  for (const c of demo.cameras) {
    assert.ok(c.sample && c.source.startsWith("/api/frame?") && c.feed.kind !== "external");
    assert.ok(c.feed.frame?.startsWith("/api/frame?"));
    if (c.feed.kind === "player") assert.ok(c.feed.player.startsWith("/api/frame?"));
    const svg = scene(c.id, true);
    assert.ok(svg && svg.startsWith("<svg"));
    assert.doesNotMatch(svg, /<script|onload=|<image/i);
  }
  assert.ok(!scene("unknown", true));
});

test("direct JSON, packed input and an external file yield the same ordered catalog", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "wall-fixture-"));
  t.after(() => rm(folder, { force: true, recursive: true }));
  const file = join(folder, "example.json");
  const raw = JSON.stringify(testWall);
  const packed = "gz:" + gzipSync(raw).toString("base64");
  await writeFile(file, raw, { mode: 0o600 });
  const wall = loadWall({ AVL_WALL_CONFIG_FILE: file });
  assert.deepEqual(loadWall({ AVL_WALL_CONFIG: packed }), wall);
  assert.deepEqual(loadWall({ AVL_WALL_CONFIG: raw }), wall);
  assert.deepEqual(wall.cameras, JSON.parse(raw).cameras);
  assert.equal(wall.demo, false);
  assert.equal(wall.cameras.length, 142);
  assert.equal(roadRows(wall).length, 97);
  assert.equal(wall.boards.flatMap((row) => row[2]).length, 97);
  assert.throws(() => loadWall({ AVL_WALL_CONFIG_FILE: file, AVL_WALL_CONFIG: raw }));
  assert.throws(() => loadWall({ AVL_WALL_CONFIG_FILE: "./private.json" }));
  assert.throws(() => loadWall({ AVL_WALL_CONFIG: "gz:broken" }));
  assert.throws(() =>
    loadWall({ AVL_WALL_CONFIG: "gz:" + gzipSync(" ".repeat(524289)).toString("base64") }),
  );
});

test("only intentionally shared metadata and playback fields reach the browser", () => {
  const input = validateWall(testWall);
  const data = browserDirectory(input);
  assert.deepEqual(Object.keys(data).sort(), ["cameras", "demo", "traffic", "weather"]);
  assert.equal(data.cameras.length, input.cameras.length);
  for (const [i, c] of data.cameras.entries()) {
    const original = input.cameras[i];
    assert.equal(original.source, c.source);
    assert.equal(original.id, c.id);
    if (c.feed.kind === "external") continue;
    if (c.feed.frame) assert.equal(c.feed.frame, "/api/frame?id=" + c.id);
    assert.equal(c.feed.fullFrame, undefined);
    if (original.feed.kind === "player" && c.feed.kind === "player") {
      assert.equal(c.feed.player, original.feed.player);
      assert.equal(c.feed.credit, original.feed.credit);
    }
  }
  assert.doesNotMatch(JSON.stringify(data), /images\.example\.org|map\/Cctv|\/snapshot\?alias/);
});
test("errors contain the field name and no source values or secrets", () => {
  const a = testWall.cameras[0];
  const bad = (x: unknown) =>
    assert.throws(
      () => validateWall(x),
      (err) =>
        err instanceof Error &&
        err.message.includes("wall configuration") &&
        !err.message.includes("hidden"),
    );
  for (const url of [
    "http://public.test/",
    "https://u:hidden" + "@" + "public.test",
    "https://[::1]/",
    "https://127.0.0.1",
    "https://localhost",
    "https://example.test/?token=demo",
    "javascript:alert(1)",
  ]) {
    bad({ ...testWall, cameras: [{ ...a, source: url }] });
  }
  for (const change of [
    { version: 2 },
    { extra: "hidden" },
    { frameOrigins: [] },
    { cameras: [] },
    { cameras: [a, a] },
    { traffic: ["square"] },
    { traffic: ["nc-999"] },
    { traffic: ["nc-64001", "nc-64001"] },
    { boards: [["Fake", 1, [60999]]] },
    { boards: [["Fake", 1, [64001, 64001]]] },
    { cameras: [{ ...a, feed: { ...a.feed, auth: "hidden" } }] },
    { cameras: [{ ...a, coords: [92, 2] }] },
    { cameras: [{ ...a, id: "../x" }] },
    { cameras: [{ ...a, source: "/invalid" }] },
    { cameras: [{ ...a, feed: { ...a.feed, refresh: 0 } }] },
    { cameras: [{ ...a, feed: { ...a.feed, player: "/river.html?autoplay=1" } }] },
    { cameras: [{ ...testWall.cameras[2], id: "nc-64002" }] },
  ])
    bad({ ...testWall, ...change });
});
test("a small custom catalog has usable links and no empty traffic shortcut", () => {
  const wall = validateWall({
    version: 1,
    cameras: [testWall.cameras[0]],
    frameOrigins: [...testWall.frameOrigins],
  });
  const dir = withSharing(createDirectory(browserDirectory(wall)));
  assert.equal(dir.fromLocation("/traffic", new URLSearchParams()).selection, undefined);
  assert.equal(dir.shareOptions(initialFilters, "Standard", ["square"], []).length, 1);
  assert.equal(dir.feedOptions.includes("DriveNC players"), false);
  assert.equal(dir.feedOptions.includes("Provider sites"), false);
  assert.equal(dir.filterCameras(initialFilters, new Set()).length, 1);
});

test("only a designated partner recording resolves a live URL, independent of camera name", () => {
  const livePage = { camera: "meadow", key: "privateExample", path: "/private/record.m3u8" };
  const settings = validateWall({ ...testWall, livePage });
  const data = browserDirectory(settings);
  assert.deepEqual(
    data.cameras.filter((c) => c.resolveLive).map((c) => c.id),
    ["meadow"],
  );
  assert.doesNotMatch(JSON.stringify(data), /privateExample|record\.m3u8/);
  for (const camera of ["absent", "nc-64001", "town-dvr"])
    assert.throws(
      () => validateWall({ ...testWall, livePage: { ...livePage, camera } }),
      /livePage.camera/,
    );
});

test("the river adapter accepts two fixed widget IDs and a local fragment only", () => {
  const river = {
    primary: "11111111-1111-4111-8111-111111111111",
    alternate: "22222222-2222-4222-8222-222222222222",
  };
  const camera = testWall.cameras[0];
  const input = (link: string) => ({
    version: 1,
    river,
    cameras: [{ ...camera, feed: { kind: "player", wall: true, player: link, refresh: 120 } }],
  });
  for (const link of ["/river.html?autoplay=1", "/river.html?autoplay=1#alternate"]) {
    const settings = validateWall(input(link));
    assert.equal(JSON.stringify(browserDirectory(settings)).includes(river.primary), false);
  }
  for (const link of [
    "/river.html?autoplay=1#<script>",
    "/river.html?autoplay=1&src=elsewhere",
    "/river.html#bad",
  ]) {
    assert.throws(() => validateWall(input(link)), /wall configuration/);
  }
});
