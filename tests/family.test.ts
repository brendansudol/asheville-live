import "./use-fixtures";
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { EventEmitter } from "node:events";
import { WebSocket } from "ws";
import { setTimeout as wait } from "node:timers/promises";
import { byId } from "../src/data";
import { initialFilters } from "../src/lib/directory";
import { filterCameras, fromLocation, townRoads, shareOptions } from "../src/data";
import { coolDown, driveWait } from "../src/lib/drive-load";
import { automaticPlayer, hasRoadPlayer } from "../src/lib/model";
import { INIT, MEDIA, readChunk, roadLimit } from "../src/lib/road-wire";
import { full, tile } from "../scripts/family/media";
import { isPublicAsset, WrongCamera, type RoadView } from "../scripts/family/players";
import { sameSite, parseWatch, packet } from "../scripts/family/protocol";
import { RoadConnection } from "../src/lib/road-connection";
import type { RequestView } from "../src/lib/road-wire";
import { Room, connectionLifetime } from "../scripts/family/room";

test("web bookmarks resolve to an exact, ordered public road set", () => {
  const filters = fromLocation("/traffic", new URLSearchParams());
  assert.equal(filters.layout, "Fit wall");
  const items = filterCameras(filters, new Set());
  assert.deepEqual(
    items.map((c) => c.id),
    townRoads,
  );
  assert.equal(items.length, roadLimit);
  assert.ok(items.every((c) => hasRoadPlayer(c) && automaticPlayer(c, "web")));
  assert.equal(automaticPlayer(byId.get("hilltop")!, "web"), false);
  assert.ok(items.every((c) => !automaticPlayer(c, "manual")));
  assert.equal(shareOptions(filters, "Fit wall", townRoads, townRoads)[0].href, "/traffic");
  const chosen = shareOptions(
    { ...initialFilters, saved: true, search: "private" },
    "Standard",
    townRoads,
    townRoads.slice(1, 4),
  );
  assert.equal(chosen.length, 3);
  for (const { href } of chosen) assert.doesNotMatch(href, /saved|private/);
  const link = new URL(chosen[1].href, "https://example.com");
  const visible = fromLocation(link.pathname, link.searchParams);
  assert.deepEqual(visible.selection, townRoads.slice(1, 4));
  const [map] = shareOptions(
    { ...initialFilters, view: "map", saved: true },
    "Compact",
    townRoads,
    [],
    townRoads[2],
  );
  assert.equal(new URL(map.href, "https://example.com").searchParams.get("pin"), townRoads[2]);
});

test("only known IDs and a matching viewer origin can open a wall", () => {
  assert.ok(sameSite("https://family.example.org", "family.example.org"));
  assert.ok(sameSite("https://family.example.org", "proxy.internal", "https://family.example.org"));
  assert.ok(sameSite("http://127.0.0.1:37800", "127.0.0.1:37800"));
  for (const origin of [
    undefined,
    "null",
    "http://family.example.org",
    "https://family.example.org/",
    "https://family.example.org.other",
    "https://family.example.org:8443",
  ]) {
    assert.equal(sameSite(origin, "family.example.org"), false);
  }
  const okay = { type: "watch", ids: [64001, 64002], focus: 64002 };
  assert.deepEqual(parseWatch(okay), okay);
  const empty = { type: "watch", ids: [], focus: null };
  assert.deepEqual(parseWatch(empty), empty);
  for (const bad of [
    null,
    [],
    {},
    { type: "get" },
    { ...okay, focus: 64004 },
    { ...okay, ids: [64002, 64002] },
    { ...okay, ids: [64002, "64001"] },
    { ...okay, ids: [64002, 91234] },
    { ...okay, ids: townRoads.map((x) => Number(x.slice(3))).concat(64009) },
    { ...okay, url: "https://example.com" },
  ])
    assert.equal(parseWatch(bad), null);
});

test("server browser requests are limited to HTTPS player dependencies", () => {
  for (const host of [
    "https://www.drivenc.gov/Map/EmbeddedMap",
    "https://cfase05.services.ncdot.gov:8887/",
    "https://cfsse13.services.ncdot.gov:8887/",
    "https://maps.googleapis.com",
  ])
    assert.ok(isPublicAsset(host));
  for (const other of [
    "http://www.drivenc.gov/",
    "https://www.drivenc.gov:8080",
    "https://localhost/",
    "https://guest" + "@" + "drivenc.gov",
    "https://cfase01.services.ncdot.gov.example.com",
    "https://other.services.ncdot.gov:8887",
    "https://cfsse13.services.ncdot.gov:9999",
    "https://127.0.0.1",
    "bad",
  ])
    assert.equal(isPublicAsset(other), false);
});

test("the server cooldown never shortens a provider's Retry-After", () => {
  const now = Date.now() - 5 * 60000;
  assert.equal(coolDown("95", now), now + 95000);
  assert.equal(coolDown("1", now), now + 95000);
  assert.equal(driveWait(now + 85000), 10000);
  assert.equal(driveWait(now + 100000), 0);
  const date = new Date(now + 150000).toUTCString();
  assert.equal(coolDown(date, now), Date.parse(date));
  assert.equal(driveWait(), 0);
});

const body = Buffer.from("an mp4 segment");
function decode(data: Buffer) {
  const wire = Uint8Array.from(data).buffer;
  return readChunk(wire);
}
test("fragments carry only camera, packet type and the expected number of bytes", () => {
  for (const type of [INIT, MEDIA] as const) {
    const chunk = decode(packet(64001, type, body));
    assert.ok(chunk);
    assert.equal(chunk.type, type);
    assert.equal(chunk.id, 64001);
    assert.equal(Buffer.from(chunk.data).toString(), body.toString());
  }
  const frame = packet(64001, INIT, body);
  frame[2] = 6;
  assert.equal(decode(frame), null);
  assert.equal(readChunk(new ArrayBuffer(6)), null);
  assert.equal(readChunk(new ArrayBuffer(1_600_001)), null);
});

// The WebSocket interface is emulated here to exercise close/rejoin races
// reproducibly without making a single request to DriveNC.
class Client extends EventEmitter {
  readyState: number = WebSocket.OPEN;
  bufferedAmount = 0;
  received: (string | Buffer)[] = [];
  code = 0;
  send(chunk: Buffer | string) {
    this.received.push(chunk);
  }
  close(code: number) {
    if (this.code) return;
    this.code = code;
    this.readyState = WebSocket.CLOSED;
    this.emit("close", code);
  }
  connect(room: Room) {
    room.attach(this as unknown as WebSocket);
    return this;
  }
  watch(ids: number[], focus: number | null = null) {
    this.emit("message", Buffer.from(JSON.stringify({ type: "watch", ids, focus })), false);
  }
  media() {
    return this.received.filter((x): x is Buffer => Buffer.isBuffer(x)).map((x) => decode(x)?.type);
  }
  notices() {
    return this.received
      .filter((x): x is string => typeof x === "string")
      .map((x) => JSON.parse(x).type);
  }
}
function setup(capacity = 8, lifetime = 120000) {
  const calls: RoadView[] = [];
  const room = new Room(
    {
      run: async (view) => {
        calls.push(view);
        await new Promise<void>((resolve) =>
          view.signal.addEventListener("abort", () => resolve(), { once: true }),
        );
      },
      reprioritize() {},
      async close() {},
    },
    capacity,
    lifetime,
  );
  return { room, calls };
}

test("two visitors share one upstream player, including after a late join and a detail resize", async (t) => {
  const { room, calls } = setup();
  t.after(() => room.close());
  const a = new Client().connect(room);
  a.watch([64001]);
  assert.equal(calls.length, 1);
  const player = calls[0];
  assert.equal(player.picture(), tile);
  player.segment({ init: body, media: body });
  assert.deepEqual(a.media(), [INIT, MEDIA]);
  const b = new Client().connect(room);
  b.watch([64001], 64001);
  assert.equal(calls.length, 1);
  assert.equal(player.picture(), full);
  assert.deepEqual(b.media(), [INIT, MEDIA]);
  assert.deepEqual(room.stats(), { viewers: 2, cameras: 1, playing: 1 });
  player.segment({ init: body, media: body });
  assert.deepEqual(b.media(), [INIT, MEDIA, MEDIA]);
  b.bufferedAmount = 2_000_000;
  player.segment({ init: body, media: body });
  assert.equal(b.media().length, 3);
  b.bufferedAmount = 0;
  player.segment({ init: body, media: body });
  assert.deepEqual(b.media().slice(-2), [INIT, MEDIA]);
  b.watch([]);
  assert.equal(b.code, 1000);
  assert.equal(player.picture(), tile);
  assert.equal(player.signal.aborted, false);
  a.watch([]);
  assert.ok(player.signal.aborted);
  assert.deepEqual(room.stats(), { viewers: 0, cameras: 0, playing: 0 });
});

test("new viewers cannot displace a full wall and unknown requests release immediately", async (t) => {
  const { room, calls } = setup(1);
  t.after(() => room.close());
  const a = new Client().connect(room);
  const b = new Client().connect(room);
  a.watch([64001]);
  b.watch([64002]);
  assert.equal(calls.length, 1);
  assert.deepEqual(b.notices(), ["busy"]);
  a.watch([]);
  b.watch([64002]);
  assert.equal(calls.length, 2);
  assert.equal(calls.at(-1)?.id, 64002);
  b.watch([]);
  const c = new Client().connect(room);
  c.watch([999999]);
  assert.equal(c.code, 1008);
  assert.equal(room.stats().viewers, 0);
});

test("a planned reconnect can reuse a live player without a new upstream start", async (t) => {
  const { room, calls } = setup(1, 20);
  t.after(() => room.close());
  const a = new Client().connect(room);
  a.watch([64001]);
  calls[0].segment({ init: body, media: body });
  await wait(40);
  assert.equal(a.code, 1012);
  assert.equal(calls[0].signal.aborted, false);
  const b = new Client().connect(room);
  b.watch([64001]);
  assert.equal(calls.length, 1);
  assert.deepEqual(b.media(), [INIT, MEDIA]);
  b.watch([]);
  assert.equal(calls[0].signal.aborted, true);
});

test("wrong camera IDs fail closed, temporary errors wait and never report a live stream", async () => {
  for (const error of [new WrongCamera(), new Error()]) {
    const room = new Room({
      run: async () => {
        throw error;
      },
      reprioritize() {},
      async close() {},
    });
    try {
      const a = new Client().connect(room);
      a.watch([64001]);
      await wait(0);
      assert.equal(a.notices().at(-1), error instanceof WrongCamera ? "unavailable" : "retrying");
      assert.equal(room.stats().playing, 0);
      assert.deepEqual(a.media(), []);
      a.watch([]);
    } finally {
      await room.close();
    }
  }
});

test("socket rotation reserves time for shutdown and ignores invalid overrides", () => {
  assert.equal(connectionLifetime("800"), 785000);
  assert.equal(connectionLifetime("300"), 285000);
  for (const bad of ["", "0", "90", "801", "2ms", "120.1", "Infinity"])
    assert.equal(connectionLifetime(bad), 255000);
});

class Transport {
  readonly OPEN = 1;
  readonly CONNECTING = 0;
  readyState = 0;
  sent: RequestView[] = [];
  onopen?: () => void;
  onclose?: (e: { code: number }) => void;
  onmessage?: (e: { data: unknown }) => void;
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code });
  }
  send(raw: string) {
    this.sent.push(JSON.parse(raw));
  }
  emit(data: unknown) {
    this.onmessage?.({ data });
  }
  notice(type: string, id?: number) {
    this.emit(JSON.stringify({ type, id }));
  }
  chunk(id: number, kind: 0 | 1) {
    const frame = packet(id, kind, body);
    this.emit(new Uint8Array(frame).buffer);
  }
}

function renewalTest() {
  const sockets: Transport[] = [];
  const updates: (number | string)[] = [];
  const transfers: number[] = [];
  const conn = new RoadConnection(
    (data, transferred) => {
      const chunk = typeof data === "string" ? undefined : readChunk(data as ArrayBuffer);
      if (transferred && chunk) transfers.push(chunk.id);
      updates.push(chunk?.id ?? JSON.parse(data as string).type);
    },
    () => true,
    () => updates.push("offline"),
    () => {
      const ws = new Transport();
      sockets.push(ws);
      return ws as unknown as globalThis.WebSocket;
    },
  );
  function watch(ids: number[], focus: number | null = null) {
    conn.watch({ type: "watch", ids, focus });
  }
  watch([64001, 64002], 64002);
  const first = sockets[0];
  first.open();
  first.notice("renew");
  first.notice("renew");
  assert.equal(sockets.length, 2);
  const next = sockets[1];
  return { first, next, watch, updates, sockets, transfers };
}

test("each camera keeps playing until its new encoder is ready, then the old copy is released", () => {
  const { first, next, watch, updates, transfers } = renewalTest();
  first.chunk(64001, MEDIA);
  next.open();
  next.notice("queued", 64001);
  next.notice("starting", 64002);
  first.chunk(64002, MEDIA);
  assert.deepEqual(updates, [64001, 64002]);
  next.chunk(64001, INIT);
  assert.deepEqual(first.sent.at(-1), { type: "watch", ids: [64002], focus: 64002 });
  first.chunk(64001, MEDIA);
  next.chunk(64001, MEDIA);
  first.chunk(64002, MEDIA);
  next.chunk(64002, INIT);
  assert.equal(first.readyState, 3);
  assert.deepEqual(first.sent.at(-1)?.ids, []);
  next.chunk(64002, MEDIA);
  assert.deepEqual(updates, [64001, 64002, 64001, 64001, 64002, 64002, 64002]);
  assert.deepEqual(transfers, [64001, 64002]);
  watch([]);
  assert.equal(next.readyState, 3);
});

test("a replacement that times out keeps the last connection, including an overlapping selection change", () => {
  const { first, next, watch, updates, sockets } = renewalTest();
  next.open();
  watch([64002, 64003], 64003);
  assert.deepEqual(first.sent.at(-1), { type: "watch", ids: [64002], focus: null });
  assert.deepEqual(next.sent.at(-1)?.ids, [64002, 64003]);
  next.close(1013);
  assert.deepEqual(first.sent.at(-1)?.ids, [64002, 64003]);
  first.chunk(64002, MEDIA);
  assert.deepEqual(updates, [64002]);
  assert.equal(sockets.length, 2);
  watch([]);
});

test("pausing during renewal shuts down both sockets and late data cannot revive them", () => {
  for (const connected of [true, false]) {
    const { first, next, watch, updates } = renewalTest();
    if (connected) next.open();
    watch([]);
    first.chunk(64002, MEDIA);
    next.chunk(64002, INIT);
    assert.equal(first.readyState, 3);
    assert.equal(next.readyState, 3);
    assert.deepEqual(updates, []);
  }
});

test("old connection expiry surfaces the pending status only for missing video", () => {
  const { first, next, watch, updates } = renewalTest();
  next.open();
  next.notice("queued", 64002);
  next.notice("retrying", 64002);
  next.chunk(64001, INIT);
  first.close(1012);
  assert.deepEqual(updates, [64001, "retrying"]);
  next.chunk(64001, MEDIA);
  next.chunk(64002, INIT);
  assert.deepEqual(updates, [64001, "retrying", 64001, 64002]);
  watch([]);
});
