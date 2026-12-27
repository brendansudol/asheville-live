import "./use-fixtures";
import test from "node:test";
import assert from "node:assert/strict";
import { cameras } from "../src/data";
import { automaticPlayer, hasRoadPlayer, localCamera } from "../src/lib/model";
import { validPicture } from "../src/lib/tab-video";

test("the viewer handles 97 public maps and two click-to-play embeds with no background player", () => {
  for (const c of cameras) {
    assert.equal(automaticPlayer(c, "manual"), false);
    assert.equal(automaticPlayer(c, "helper"), localCamera(c));
    assert.equal(automaticPlayer(c, "tab"), hasRoadPlayer(c) || ["cascade", "ridge"].includes(c.id));
    if (hasRoadPlayer(c) && c.feed.kind === "snapshot") assert.equal(c.id, "nc-" + c.feed.driveNC!.id);
  }
  assert.equal(cameras.filter((c) => automaticPlayer(c, "tab")).length, 99);
});

test("the cropped video must fit the 600 by 480 DriveNC map", () => {
  assert(validPicture([102, 133, 395, 222]));
  for (const rect of [
    undefined,
    null,
    [],
    [0, 0, 100, 50],
    [NaN, 100, 400, 250],
    [10, -10, 395, 222],
    [390, 100, 395, 222],
    [0, 0, 600, 640],
    [0, 0, Infinity, 480],
    ["0", 5, 395, 222],
  ])
    assert.equal(validPicture(rect), false);
});

import { widgetFor } from "../scripts/traffic/widget";
import { siteOrigin, preferenceFile, wallPreferences } from "../scripts/traffic/window";
import { roadWidgetUrl } from "../src/lib/model";

test("the driver only operates the expected public map at the matching coordinates", () => {
  const roads = cameras.filter(hasRoadPlayer);
  for (const camera of roads) {
    const url = roadWidgetUrl(camera);
    assert.equal(widgetFor(camera.id, url), Number(camera.id.slice(3)));
    assert.equal(widgetFor(camera.id, url + "#change"), null);
    assert.equal(widgetFor(camera.id, url.replace("www.drivenc.gov", "example.org")), null);
    assert.equal(widgetFor("hilltop", url), null);
  }
  assert.equal(widgetFor(roads[0].id, roadWidgetUrl(roads[1])), null);
});
test("only validated local wall settings and recent start times persist between launches", () => {
  const stamp = Date.now();
  assert.deepEqual(
    wallPreferences({
      "avl.favorites.v1": JSON.stringify(["nc-64001", "nc-64001", "invalid"]),
      "avl.density.v1": JSON.stringify("Standard"),
      "avl.video-limit.v2": JSON.stringify("Many"),
      "avl.autoplay.v1": "true",
      "avl.widget-starts.v1": JSON.stringify([stamp - 100000, stamp, stamp + 5000]),
      unrelated: "true",
    }),
    {
      "avl.favorites.v1": '["nc-64001"]',
      "avl.density.v1": '"Standard"',
      "avl.autoplay.v1": "true",
      "avl.widget-starts.v1": JSON.stringify([stamp]),
    },
  );
});

test("hosted mode requires an explicit site and separates deployment preferences", () => {
  assert.equal(siteOrigin("https://wall.example.test/"), "https://wall.example.test");
  assert.equal(siteOrigin("http://127.0.0.1:3107"), "http://127.0.0.1:3107");
  for (const raw of [
    "",
    "https://",
    "http://wall.example.test",
    "//example.test",
    "file:///tmp/test",
    "https://a.test/path",
    "https://a.test/../",
    "https://wall.example.test?token=x",
    "https://a.test/#foo",
    "https://user:pass" + "@" + "a.test",
    "https://a.test" + "@" + "bad.test",
    "https://a.test\\other",
    "https://a.test\nother",
    "https://a.test//evil.test/",
  ])
    assert.throws(() => siteOrigin(raw));
  assert.equal(preferenceFile(), ".local/viewer.json");
  assert.equal(preferenceFile("https://A.test/"), preferenceFile("https://a.test"));
  assert.notEqual(preferenceFile("https://a.test"), preferenceFile("https://b.test"));
  assert.notEqual(preferenceFile("https://a.test"), preferenceFile());
});
