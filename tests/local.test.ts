import "./use-fixtures";
import test from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { byId, cameras } from "../src/data";
import { boards } from "../scripts/traffic/boards";
import { validOffer, quality } from "../scripts/traffic/peer";
import { StartQueue, schedule } from "../scripts/traffic/sources";
import { localRequest } from "../scripts/traffic/access";

test("DriveNC list hints are a partition of the road directory", () => {
  const ids = boards.flatMap(([, page, entries]) => {
    assert.ok(page >= 1 && entries.length <= 10);
    return entries.map((id) => "nc-" + id);
  });
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    ids.sort(),
    cameras
      .filter((c) => c.provider === "NCDOT")
      .map((c) => c.id)
      .sort(),
  );
});

test("public embed addresses are per camera and do not contain rotating media URLs", () => {
  const list = cameras.filter(
    (c) => c.provider === "ResortCams" || c.id === "hilltop" || c.id === "stone-lodge",
  );
  assert.equal(list.length, 12);
  const urls = new Set();
  for (const { feed, id } of list) {
    assert.ok(feed.kind === "player" && feed.wall && feed.partner);
    assert.equal(new URL(feed.player).search, "");
    if (id === "hilltop") {
      assert.equal(feed.player, "https://opencctv.org/embed/example");
      assert.match(feed.credit!, /example$/);
    } else if (id === "stone-lodge") assert.equal(new URL(feed.player).hostname, "share.earthcam.net");
    else {
      assert.equal(feed.format, "hls");
      assert.equal(new URL(feed.player).origin, "https://media.example.org");
      assert.ok(feed.player.endsWith("/playlist.m3u8"));
      const name = new URL(feed.frame!).searchParams.get("streamname");
      assert.ok(name && feed.player.includes(name));
    }
    urls.add(feed.player);
  }
  assert.equal(urls.size, list.length);
  for (const id of ["mill-house", "forest-hut"]) {
    const c = byId.get(id)!;
    assert.ok(c.feed.kind === "player" && c.feed.format === "hls" && c.feed.wall && c.feed.partner);
    assert.equal(new URL(c.feed.player).search, "");
  }
});

test("start estimates respect the rolling budget, provider pauses and cross-tab gaps", () => {
  const timeline = schedule([], 100, 1000000);
  assert.equal(timeline[0], 1000000);
  assert.equal(timeline[7], 1011900);
  for (let i = 1; i < timeline.length; i++) {
    assert.ok(timeline[i] - timeline[i - 1] >= 1700);
    if (i >= 8) assert.ok(timeline[i] - timeline[i - 8] >= 65000);
  }
  assert.deepEqual(schedule(timeline.slice(0, 8), 3, 1013000), timeline.slice(8, 11));
  assert.equal(schedule(timeline.slice(0, 7), 2, 1013000, 1200000)[0], 1200000);
});

test("a focused camera goes first and queued offscreen work is dropped", async () => {
  const gate = new StartQueue(1);
  const order: string[] = [];
  gate.backoff(0.03);
  const still = new AbortController();
  const gone = new AbortController();
  const task = (id: string, priority: boolean, signal: AbortSignal) =>
    gate.run(
      signal,
      () => priority,
      async () => {
        order.push(id);
      },
    );
  const first = task("tile", false, still.signal);
  const skipped = task("offscreen", true, gone.signal);
  const focused = task("viewer", true, still.signal);
  gone.abort();
  await Promise.all([first, focused, assert.rejects(skipped)]);
  assert.deepEqual(order, ["viewer", "tile"]);
});

test("signaling accepts only matching local origins, with one receive-only video", () => {
  const request = (host: string, origin?: string, remoteAddress = "127.0.0.1") =>
    ({ headers: { host, origin }, socket: { remoteAddress } }) as IncomingMessage;
  const host = "127.0.0.1:37619";
  assert.ok(localRequest(request(host, "http://" + host), 37619, true));
  assert.ok(!localRequest(request(host), 37619, true));
  assert.ok(!localRequest(request(host, "https://example.org"), 37619, true));
  assert.ok(!localRequest(request(host, "http://" + host, "192.0.2.1"), 37619, true));
  assert.ok(!localRequest(request("example.org"), 37619));
  const offer = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\nc=IN IP4 0.0.0.0\r\na=recvonly\r\n";
  assert.ok(validOffer(offer));
  for (const s of [
    undefined,
    "",
    offer + "a=candidate:1\r\n",
    offer + "m=audio 9\r\n",
    offer.replace("recvonly", "sendrecv"),
    offer.replace("0.0.0.0", "192.0.2.1"),
    offer + "a".repeat(20000),
  ])
    assert.ok(!validOffer(s));
  assert.ok(quality(120).fps < quality(380).fps && quality(380).width < quality(1024).width);
});

import { biltmorePlayer } from "../src/lib/biltmore";
test("Biltmore only accepts the published live endpoint for this specific camera", () => {
  const expected = { key: "example", path: "/media/example/playlist.m3u8" };
  const url = "https://videos-3.earthcam.com" + expected.path;
  const page = (stream: string, liveon = true) =>
    "var json_base = " + JSON.stringify({ cam: { example: { stream, liveon } } }) + ";\n";
  assert.equal(biltmorePlayer(page(url), expected), url);
  for (const input of [
    page(url, false),
    page(url.replace("https:", "http:")),
    page(url.replace("videos-3.", "wrong.")),
    page(url.replace(".com/", ".com.evil.invalid/")),
    page(url.replace("media", "other")),
    "",
    "var json_base = {invalid};\n",
  ])
    assert.equal(biltmorePlayer(input, expected), null);
});
