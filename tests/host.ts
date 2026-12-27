// One production build, no external network. The explicit --configured
// switch checks the operator's catalog locally. Nothing is logged from it.
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { loadWall } from "../src/data/config";
import { demo } from "../src/data/catalog";
import { testWall } from "./fixtures";
import { openServer, packed } from "./server";

function socketStatus(origin: string, cookie?: string) {
  return new Promise<number>((resolve, reject) => {
    const ws = new WebSocket(origin.replace(/^http/, "ws") + "/api/roads/live", {
      origin,
      handshakeTimeout: 5000,
      headers: cookie ? { cookie } : {},
    });
    ws.once("unexpected-response", (_req, response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    ws.once("open", () => {
      ws.close();
      resolve(101);
    });
    ws.on("error", reject);
  });
}

async function main() {
  let config = packed(testWall);
  const external = process.argv.includes("--configured");
  if (external) {
    const { AVL_WALL_CONFIG_FILE: file, AVL_WALL_CONFIG: raw } = process.env;
    if (!file && !raw) throw new Error("Provide a wall configuration to check.");
    const settings = loadWall(process.env);
    const { demo: sample, ...body } = settings;
    assert.equal(sample, false);
    const frameOrigins = new Set<string>();
    for (const { feed } of body.cameras)
      if (feed.kind !== "external") {
        for (const url of [feed.frame, feed.fullFrame]) if (url) frameOrigins.add(new URL(url).origin);
      }
    config = packed({ ...body, version: 1, frameOrigins: [...frameOrigins] });
  }
  const expected = loadWall({ AVL_WALL_CONFIG: config });
  await openServer(config, false, true);
  await openServer("invalid", true, true);
  const examples = await openServer("", false);
  assert.ok(examples);
  try {
    const data = await (await fetch(examples.origin + "/api/cameras")).json();
    assert.equal(data.features.length, demo.cameras.length);
    assert.equal(
      data.features.every((f: { properties: { sample: boolean } }) => f.properties.sample),
      true,
    );
  } finally {
    await examples.close();
  }

  const host = await openServer(config);
  assert.ok(host);
  const { origin, password } = host;
  try {
    const door = await (await fetch(origin + "/")).text();
    assert.ok(door.includes('type="password"'));
    assert.ok(!door.includes(expected.cameras[0].name));
    for (const path of [
      "/api/roads/status",
      "/api/cameras",
      "/api/weather",
      "/api/biltmore",
      "/river.html",
      "/api/frame?id=" + expected.cameras[0].id,
    ]) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 401);
      assert.equal(r.headers.get("cache-control"), "private, no-store");
    }
    assert.equal(await socketStatus(origin), 403);
    const unlock = await fetch(origin + "/access", {
      method: "POST",
      body: new URLSearchParams({ password, next: "/traffic" }),
      redirect: "manual",
      headers: { origin },
    });
    assert.equal(unlock.status, 303);
    assert.equal(unlock.headers.get("location"), "/traffic");
    const cookie = unlock.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const headers = { cookie };
    const result = await fetch(origin + "/api/cameras", { headers });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    const features = (await result.json()).features;
    assert.equal(features.length, expected.cameras.length);
    assert.ok(
      expected.cameras.every(
        (c, i) =>
          features[i].id === c.id &&
          features[i].properties.source === c.source &&
          !features[i].properties.sample,
      ),
    );
    const res = await fetch(origin + "/", { headers });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes(expected.cameras[0].id));
    assert.ok(!html.includes(password) && !html.includes(config));
    for (const { feed } of expected.cameras)
      if (feed.kind !== "external") {
        for (const u of [feed.frame, feed.fullFrame])
          if (u && u.length > 30 && !u.includes("?"))
            assert.ok(!html.includes(JSON.stringify(u)), "Unexpected image URL in page");
      }
    assert.equal(await socketStatus(origin, cookie), 101);
    const status = await (await fetch(origin + "/api/roads/status", { headers })).json();
    assert.equal(status.cameras, 0);
    console.log(
      "Same build served",
      demo.cameras.length,
      "examples and",
      features.length,
      "configured views. Startup, access, cache, page, GeoJSON and socket checks passed. No players opened.",
    );
  } finally {
    await host.close();
  }
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : "Failed");
  process.exitCode = 1;
});
