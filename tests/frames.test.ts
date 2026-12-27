import "./use-fixtures";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { GET } from "../src/app/api/frame/route";
import { frameUrl, type FrameSize } from "../src/lib/model";
import { maxBytes } from "../src/lib/frames";

const url = (id: string, size: FrameSize = "preview") =>
  new Request("http://localhost" + frameUrl(id, size));

test("the three frame sizes resize without enlarging or losing timestamps", async (t) => {
  const jpeg = await sharp({ create: { width: 1024, height: 576, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
  const date = new Date("2025-12-02T16:29:00Z");
  t.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, "https://www.drivenc.gov/map/Cctv/64001");
    return new Response(new Uint8Array(jpeg), {
      headers: { "content-type": "image/jpeg", "last-modified": date.toUTCString() },
    });
  });
  for (const [variant, width] of [
    ["thumb", 288],
    ["preview", 680],
    ["full", 1024],
  ] as const) {
    const response = await GET(url("nc-64001", variant));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-Frame-Updated"), String(date.getTime()));
    assert.equal(response.headers.get("Content-Type"), "image/webp");
    assert.match(response.headers.get("Vercel-CDN-Cache-Control") ?? "", /s-maxage=48/);
    const output = await sharp(await response.arrayBuffer()).metadata();
    assert.equal(output.format, "webp");
    assert.equal(output.width, width);
  }
});

test("the frame reader recognizes both public snapshot paths", async (t) => {
  const jpeg = await sharp({ create: { width: 480, height: 270, channels: 3, background: "#123" } })
    .jpeg()
    .toBuffer();
  const paths = ["/streams/", "/streams_storage/"];
  let requested = 0;
  t.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    assert.equal(init.redirect, "manual");
    const path = paths[Math.floor(requested++ / 2)];
    const target = "https://s10.ipcamlive.com" + path + "example/snapshot.jpg";
    if (requested % 2) return new Response(null, { status: 302, headers: { location: target } });
    assert.equal(String(input), target);
    return new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg" } });
  });
  for (const id of ["street", "valley"]) {
    const response = await GET(url(id));
    assert.equal(response.status, 200);
    assert.equal(response.headers.has("X-Frame-Updated"), false);
  }
  assert.equal(requested, 4);
});

test("invalid images and unavailable cameras return a retryable response", async (t) => {
  const cases = [
    new Response(null, { status: 503 }),
    new Response("No image", { headers: { "content-type": "text/plain" } }),
    new Response(new Uint8Array(1), { headers: { "content-type": "image/png" } }),
    new Response(new Uint8Array(1), {
      headers: { "content-type": "image/jpeg", "content-length": String(maxBytes + 1) },
    }),
    new Response(new Uint8Array(maxBytes + 1), { headers: { "content-type": "image/jpeg" } }),
  ];
  t.mock.method(globalThis, "fetch", async () => cases.shift());
  for (let i = cases.length; i > 0; i--) {
    const response = await GET(url("nc-64001"));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("Retry-After"), "30");
    assert.equal(response.body, null);
  }
  assert.equal(cases.length, 0);
});
