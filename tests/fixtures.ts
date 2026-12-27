import type { Camera, Feed } from "../src/lib/model";

// Reserved examples for the mocked provider clients. All external requests are
// intercepted. Coordinates form a grid and don't describe real installations.
const base = "https://images.example.org";
const widget = "https://g1.ipcamlive.com";
const frame = (id: string) => base + "/" + id + ".jpg";
const camera = (id: string, name: string, feed: Feed, extra: Partial<Camera> = {}): Camera => ({
  id,
  name,
  area: "Demo valley",
  provider: "Example",
  description: "Test " + id,
  category: "City",
  precision: "area",
  coords: [35.6, -82.56],
  source: "https://sources.example.org/" + id,
  feed,
  ...extra,
});
const roads = Array.from({ length: 97 }, (_, i) => {
  const n = 64001 + i,
    code = i === 0 ? "DEMO10-ORCHARD_HILL" : "TEST-" + n;
  const name = i === 0 ? "Orchard & Hill" : i === 2 ? "I-240 Juniper Ave" : "Road " + n;
  return camera(
    "nc-" + n,
    name,
    {
      kind: "snapshot",
      refresh: 60,
      driveNC: { id: n, code },
      frame: "https://www.drivenc.gov/map/Cctv/" + n,
    },
    {
      category: "Traffic",
      precision: "site",
      coords: [35.585 + (i % 12) * 0.006, -82.57 + Math.floor(i / 12) * 0.008],
      provider: "NCDOT",
      tags: code,
      source: "https://roads.example.org/camera-" + n,
      description: "DriveNC camera " + n,
    },
  );
});
const player = (
  id: string,
  url: string,
  extra: Partial<Extract<Feed, { kind: "player" }>> = {},
): Feed => ({
  kind: "player",
  refresh: 60,
  player: url,
  wall: true,
  frame: frame(id),
  ...extra,
});
const partners = Array.from({ length: 12 }, (_, i) => {
  const id = ["meadow", "town-dvr", "mill-house", "forest-hut"][i] ?? "resort-" + i;
  const url = "https://media.example.org/" + id + "/playlist.m3u8";
  return camera(
    id,
    id === "mill-house" ? "Mill House" : "Resort " + i,
    player(id, url, {
      partner: true,
      format: "hls",
      frame: id === "forest-hut" ? undefined : frame(id) + "?streamname=" + id,
      ...(i === 1 ? { replay: url + "?DVR" } : {}),
    }),
    {
      provider: i === 2 ? "EarthCam" : i === 3 ? "Example" : "ResortCams",
      category: "Mountains",
      description: i === 1 ? "Replay available" : "Test view",
      coords: [35.61 + i * 0.011, -82.69 - i * 0.014],
      source: "https://sources.example.org/" + (i === 2 ? "earthcam/" : "") + id,
    },
  );
});
const park = camera(
  "hilltop",
  "Hilltop Hotel",
  player("hilltop", "https://opencctv.org/embed/example", {
    credit: "https://opencctv.example.org/example",
    partner: true,
  }),
  { provider: "EarthCam" },
);
const lodge = camera(
  "stone-lodge",
  "Stone Lodge",
  player("stone-lodge", "https://share.earthcam.net/example", { partner: true }),
  { provider: "EarthCam" },
);
const hills = Array.from({ length: 3 }, (_, i) =>
  camera(
    "hill-" + i,
    "Hill " + i,
    player("hill-" + i, widget + "/view?alias=test" + i + "&mute=1", {
      frame: widget + "/snapshot?alias=test" + i,
    }),
    { category: "Mountains", provider: "Test Hill" },
  ),
);
const town = camera("square", "Central Square", player("square", widget + "/view?alias=demo"));
const others = [
  camera("market", "Market", player("market", widget + "/view?alias=market")),
  camera("street", "Street", {
    kind: "snapshot",
    frame: widget + "/snapshot?alias=example1",
    refresh: 60,
  }),
  camera(
    "valley",
    "Valley",
    { kind: "snapshot", frame: widget + "/snapshot?alias=example2", refresh: 60 },
    { coords: [35.3, -82.23] },
  ),
  camera(
    "cascade",
    "Cascade",
    player("cascade", "https://live1.brownrice.com/embed/demo1", { localVideo: true }),
  ),
  camera(
    "ridge",
    "Ridge",
    player("ridge", "https://live2.brownrice.com/embed/demo2", { localVideo: true }),
  ),
  camera("creek", "Creek", player("creek", widget + "/view?alias=creek"), { category: "Water" }),
  camera("stream", "Stream", player("stream", widget + "/view?alias=stream"), { category: "Water" }),
  camera(
    "summit",
    "Blue Summit",
    { kind: "snapshot", frame: frame("summit"), refresh: 60 },
    { coords: [35.77, -82.28], category: "Mountains" },
  ),
  camera(
    "peak",
    "Peak",
    { kind: "snapshot", frame: frame("peak"), refresh: 60 },
    { coords: [35.772, -82.281], category: "Mountains" },
  ),
];
const cameras = [
  town,
  park,
  roads[0],
  partners[0],
  others[0],
  ...roads.slice(1, 3),
  lodge,
  ...partners.slice(1),
  ...hills,
  ...others.slice(1),
];
for (let i = 0; cameras.length < 48; i++)
  cameras.push(
    camera(
      "pond-" + i,
      "Pond " + i,
      { kind: "snapshot", refresh: 120, frame: frame("pond-" + i) },
      { category: "Water", coords: [35.18 + i * 0.011, -82.85 + i * 0.019] },
    ),
  );
cameras.push(...roads.slice(3));

export const testWall = {
  version: 1,
  cameras,
  weather: true,
  traffic: roads.slice(0, 8).map((c) => c.id),
  boards: Array.from({ length: 10 }, (_, i) => [
    "Test county",
    i + 1,
    roads.slice(i * 10, i * 10 + 10).map((c) => Number(c.id.slice(3))),
  ]),
  frameOrigins: [base, widget, "https://www.drivenc.gov"],
};
