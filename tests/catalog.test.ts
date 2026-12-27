import "./use-fixtures";
import test from "node:test";
import assert from "node:assert/strict";
import { cameras, byId, filterCameras, parseFilters } from "../src/data";
import { miles } from "../src/lib/model";
import { initialFilters, makeUrl, type Filters } from "../src/lib/directory";

test("camera ids, coverage and publisher links are valid", () => {
  assert.equal(cameras.length, byId.size);
  assert.equal(new Set(cameras.map((c) => c.id)).size, cameras.length);
  for (const c of cameras) {
    assert.match(c.id, /^[a-z0-9-]+$/);
    assert.equal(new URL(c.source).protocol, "https:");
    assert.ok(c.name && c.area && c.description && c.provider);
    assert.ok(miles(c.coords) < 42, c.id);
    if (c.feed.kind === "external") continue;
    assert.ok(c.feed.refresh >= 60);
    if (c.feed.frame) assert.equal(new URL(c.feed.frame).protocol, "https:");
    else assert.equal(c.id, "forest-hut");
    if (c.feed.kind === "player")
      assert.ok(
        /^\/river\.html\?autoplay=1(#[a-z0-9][a-z0-9-]{0,63})?$/.test(c.feed.player) ||
          new URL(c.feed.player).protocol === "https:",
      );
  }
});
test("filter state survives sharing", () => {
  const f: Filters = {
    category: "City",
    kind: "Live video",
    order: "Nearest first",
    search: "Market + valley",
    view: "map",
    saved: true,
    area: [-83, 35, -82, 36],
    layout: "Fit wall",
  };
  const p = new URL(makeUrl(f, "square", "market"), "https://example.org").searchParams;
  assert.deepEqual(parseFilters(p), f);
  assert.equal(p.get("pin"), "market");
  assert.equal(p.get("camera"), "square");
  assert.deepEqual(
    parseFilters(new URLSearchParams("order=bogus&category=undefined&type=Now")),
    initialFilters,
  );
  for (const bbox of ["-83,35,-82", "0,,1,1", "13,-5,-12,46", "0,0,200,90", "1,2,NaN,4"]) {
    assert.equal(parseFilters(new URLSearchParams({ bbox })).area, null);
  }
});

test("regional walls keep only the requested area and feed types", () => {
  const results = filterCameras(
    { ...initialFilters, area: [-82.59, 35.57, -82.5, 35.64], kind: "Video + snapshots" },
    new Set(),
  );
  assert.ok(results.some((c) => c.id === "square"));
  assert.ok(results.some((c) => c.id === "nc-64001"));
  assert.ok(results.every((c) => c.feed.kind !== "external"));
  assert.ok(!results.some((c) => c.id === "valley"));
});
test("search handles interstate punctuation, provider, location and favorites", () => {
  const selected = new Set(["nc-64001", "square"]);
  const results = (delta: Partial<Filters>) => filterCameras({ ...initialFilters, ...delta }, selected);
  assert.deepEqual(
    results({ saved: true }).map((c) => c.id),
    ["square", "nc-64001"],
  );
  assert.equal(results({ search: "i240 Juniper" })[0].id, "nc-64003");
  assert.equal(results({ search: "i-240 Juniper Ave" })[0].id, "nc-64003");
  assert.equal(results({ search: "NCDOT", saved: true, category: "Traffic" })[0].id, "nc-64001");
  assert.equal(results({ search: "DEMO10-ORCHARD_HILL" })[0].id, "nc-64001");
  assert.equal(results({ category: "City", kind: "Live video", search: "market" })[0].id, "market");
  assert.equal(results({ saved: true, category: "Water" }).length, 0);
  const sorted = results({ order: "Nearest first" });
  assert.ok(sorted.every((c, i) => i === 0 || miles(c.coords) >= miles(sorted[i - 1].coords)));
});

import { fitWall } from "../src/lib/fit";
import { createQueue } from "../src/lib/queue";
import { GET as geojson } from "../src/app/api/cameras/route";
import { GET as frame } from "../src/app/api/frame/route";

test("overview fits a desktop screen and always preserves a usable tile size", () => {
  for (const [width, height] of [
    [1360, 720],
    [1900, 990],
    [1130, 760],
  ]) {
    for (const n of [1, 2, 3, 4, 11, 18, 48, 97, cameras.length]) {
      const grid = fitWall(width, height, n);
      assert.ok(grid.columns * grid.rows >= n);
      assert.ok((grid.width + 4) * grid.columns - 4 <= width + 0.001);
      assert.ok((grid.height + 4) * grid.rows - 4 <= height + 0.001);
    }
  }
  const phone = fitWall(366, 660, cameras.length);
  assert.ok(phone.width >= 74 && phone.height >= 46);
});
test("preview queue limits concurrency and drops cancelled work", async () => {
  const run = createQueue(2);
  let current = 0,
    peak = 0;
  const control = new AbortController();
  const tasks = Array.from({ length: 9 }, () =>
    run(control.signal, async () => {
      peak = Math.max(++current, peak);
      await new Promise((resolve) => setTimeout(resolve, 2));
      current--;
    }),
  );
  const abort = new AbortController();
  const skipped = run(abort.signal, async () => assert.fail("aborted tasks must not start"));
  abort.abort();
  await Promise.all([...tasks, assert.rejects(skipped)]);
  assert.equal(peak, 2);
});
test("GeoJSON uses longitude first, with one point per camera", async () => {
  const result = await geojson().json();
  assert.equal(result.type, "FeatureCollection");
  assert.equal(result.features.length, cameras.length);
  for (const [i, c] of cameras.entries()) {
    assert.deepEqual(result.features[i].geometry.coordinates, [c.coords[1], c.coords[0]]);
    assert.equal(result.features[i].properties.source, c.source);
  }
});
test("frame route accepts only catalog IDs and known sizes", async () => {
  for (const query of [
    "id=missing",
    "url=https://example.org",
    "id=square&url=test",
    "id=square&id=cascade",
    "id=pond-1&size=1",
    "id=forest-hut",
  ]) {
    assert.equal((await frame(new Request("https://example.org/api/frame?" + query))).status, 404);
  }
});

test("DriveNC embeds resolve published coordinates and never contain video credentials", async () => {
  const { hasRoadPlayer, roadWidgetUrl } = await import("../src/lib/model");
  const roads = filterCameras({ ...initialFilters, kind: "DriveNC players" }, new Set());
  assert.ok(roads.length > 90);
  assert.equal(roads.length, cameras.filter((c) => c.provider === "NCDOT").length);
  for (const c of roads) {
    assert.ok(hasRoadPlayer(c));
    const url = new URL(roadWidgetUrl(c));
    assert.equal(url.origin, "https://www.drivenc.gov");
    assert.equal(url.pathname, "/Map/EmbeddedMap");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      lat: String(c.coords[0]),
      lng: String(c.coords[1]),
      zoom: "17",
      layers: "Cameras",
      size: "1",
    });
    if (c.feed.kind === "snapshot") assert.equal(c.id, "nc-" + c.feed.driveNC?.id);
  }
  assert.throws(() => roadWidgetUrl(byId.get("hilltop")!));
});
test("all Test Hill angles have distinct full players and matching previews", () => {
  const cams = cameras.filter((c) => c.provider === "Test Hill");
  assert.equal(cams.length, 3);
  const ids = new Set<string>();
  for (const c of cams) {
    assert.ok(c.feed.kind === "player" && c.feed.wall);
    const player = new URL(c.feed.player),
      frame = new URL(c.feed.frame!);
    assert.equal(player.hostname, "g1.ipcamlive.com");
    assert.equal(player.searchParams.get("alias"), frame.searchParams.get("alias"));
    assert.equal(player.searchParams.get("mute"), "1");
    assert.equal(player.searchParams.get("token"), null);
    ids.add(player.searchParams.get("alias")!);
  }
  assert.equal(ids.size, 3);
});

test("all 14 partner feeds have attribution and the only DVR option is the fixture recording", () => {
  const partners = cameras.filter((c) => c.feed.kind === "player" && c.feed.partner);
  assert.equal(partners.length, 14);
  let backups = 0;
  for (const c of partners) {
    const feed = c.feed;
    assert.ok(c.provider && c.source.startsWith("https://") && feed.kind === "player" && feed.wall);
    if (!feed.replay) continue;
    backups++;
    assert.equal(c.id, "town-dvr");
    assert.equal(feed.replay, "https://media.example.org/town-dvr/playlist.m3u8?DVR");
    assert.equal(feed.replay, feed.player + "?DVR");
    assert.match(c.description, /Replay/);
  }
  assert.equal(backups, 1);
});
