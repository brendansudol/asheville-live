import "./isolated";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { still } from "../demo/illustration";
import { safeBrowserRequest } from "../lib/players";
import { allowedRedirect } from "../lib/stills";
import { prepare, sourceIsOld } from "../lib/picture";
import {
  FIRST,
  LAST,
  TOLERANCE,
  slots,
  due,
  onTime,
  roster,
  key,
  emptyArchive,
  localDate,
  availableUntil,
  latestSaved,
  planned,
  type Entry,
} from "../lib/plan";
import { createView, present } from "../lib/view";
import { publicPlan } from "../lib/plan";
const { summary, forPeriod, dayProgress, csvText } = createView(publicPlan);
import { enabled, noStore } from "../lib/store";
import { GET as serve } from "../app/api/image/route";
test("Fixed seven-day calendar, with a closed sample window", () => {
  assert.equal(roster.length, 9);
  assert.equal(slots.length, 343);
  assert.equal(planned, 1575);
  assert.equal(new Date(FIRST).toISOString(), "2024-01-15T12:00:00.000Z");
  assert.equal(new Date(LAST).toISOString(), "2024-01-22T00:00:00.000Z");
  assert.equal(localDate(LAST), "2024-01-21");
  const photos = new Set<string>(),
    perDay: Record<string, number> = {};
  for (const t of slots) {
    const et = new Date(t - 5 * 3600 * 1000);
    assert(et.getUTCHours() >= 7 && et.getUTCHours() <= 19);
    if (et.getUTCHours() === 19) assert.equal(et.getUTCMinutes(), 0);
    for (const c of due(t)) {
      photos.add(key(c.id, t));
      const day = localDate(t);
      perDay[day] = (perDay[day] ?? 0) + 1;
    }
  }
  assert.equal(photos.size, 1575);
  assert.deepEqual(Object.values(perDay), new Array(7).fill(225));
  assert.deepEqual(
    due(slots[1]).map((c) => c.id),
    ["market", "terrace", "spruce"],
  );
  for (const c of roster)
    assert.equal(
      slots.filter((t) => due(t).includes(c)).length,
      c.fast ? 343 : 91,
    );
});
test("No future captures, late backfills, after-hours restart or wrong camera", () => {
  assert.equal(onTime(0, FIRST - 1), true);
  assert.equal(onTime(0, FIRST), false);
  assert.equal(onTime(FIRST, FIRST - 1), false);
  assert.equal(onTime(FIRST, FIRST + 500), true);
  assert.equal(onTime(LAST, LAST + TOLERANCE + 1), false);
  assert.equal(onTime(LAST + 900000, LAST + 900000), false);
  assert(!due(FIRST + 1700).length);
  assert.throws(() => key("ridge", slots[1]));
  assert.throws(() => key("terrace", slots.at(-1)! + 900000));
  assert.notEqual(key("terrace", 0), key("terrace", FIRST));
});
test("Only the nine generated sources are in the archive template", async () => {
  assert.equal(new Set(roster.map((c) => c.id)).size, 9);
  for (const c of roster) {
    assert.equal(c.url, "sample://" + c.id);
    const raw = await still(c.id, FIRST);
    const { entry } = await prepare(c.id, FIRST, FIRST, raw);
    assert.equal(entry.state, "saved");
    assert.equal(entry.width, 896);
  }
});
test("Source adapters only accept their approved CDN patterns", () => {
  const testUrl = "https://stream.resortcams.com/example.m3u8";
  assert.ok(safeBrowserRequest(testUrl));
  for (const url of [
    "http://opencctv.org",
    "https://localhost",
    "https://opencctv.org.invalid",
    "https://fake:123" + "@" + "opencctv.org",
    "https://10.0.0.5",
    "https://videos-3.earthcam.com:3000",
    "file:///tmp/x",
    "blob:test",
    "https://127.0.0.1",
  ])
    assert(!safeBrowserRequest(url));
  assert(
    allowedRedirect(
      "https://s567.ipcamlive.com/streams_storage/hp-test/snapshot.jpg",
    ),
  );
  for (const url of [
    "https://s1.ipcamlive.com/x",
    "https://s1.ipcamlive.com/streams/../snapshot.jpg",
    "https://s9.ipcamlive.com.evil/streams/abc/snapshot.jpg",
  ])
    assert(!allowedRedirect(url));
});
test("Reject stale timestamps and bad data, retain nighttime images with detail, identify exact repeats", async () => {
  const t = FIRST;
  assert(sourceIsOld("terrace", t, t - 20 * 60000));
  assert(!sourceIsOld("lookout", t, t - 20 * 60000));
  assert(sourceIsOld("terrace", t, t + 9 * 60000));
  const raw = { data: Buffer.from([1, 2, 3]), method: "still" as const };
  const stale = await prepare("terrace", t, t, {
    ...raw,
    modified: t - 3600000,
  });
  assert.equal(stale.entry.state, "expired-source");
  assert.equal(stale.bytes, undefined);
  await assert.rejects(() => prepare("terrace", t, t, raw));
  const solid = await sharp({
    create: { width: 640, height: 360, channels: 3, background: "#222" },
  })
    .png()
    .toBuffer();
  const blank = await prepare("terrace", t, t, { ...raw, data: solid });
  assert.equal(blank.entry.state, "unavailable");
  assert(!blank.bytes);
  const wide = await sharp(solid)
    .composite([
      {
        input: {
          create: {
            width: 160,
            height: 112,
            channels: 3,
            background: "#b0dabb",
          },
        },
        left: 130,
        top: 76,
      },
    ])
    .png()
    .toBuffer();
  const a = await prepare("terrace", t, t, { ...raw, data: wide });
  assert.equal(a.entry.state, "saved");
  assert.equal(a.entry.width, 640);
  assert.equal(a.entry.bytes, a.bytes?.length);
  const b = await prepare(
    "terrace",
    slots[1],
    slots[1],
    { ...raw, data: wide },
    a.entry,
  );
  assert.equal(b.entry.state, "unchanged");
  assert.equal(b.entry.sameAs, t);
  assert.equal(b.bytes, undefined);
});
test("Preflight entries don’t inflate totals, repeats and outages remain distinguishable, CSV includes missed batches", () => {
  const e: Entry = {
    slot: 0,
    at: FIRST - 500000,
    id: "terrace",
    state: "saved",
    bytes: 999,
  };
  const log = emptyArchive();
  log.batches[0] = [e];
  assert.equal(summary(log, FIRST - 1).saved.length, 0);
  log.batches[FIRST] = [
    { ...e, slot: FIRST, at: FIRST },
    { ...e, id: "market", slot: FIRST, state: "unchanged" },
    { ...e, id: "ridge", slot: FIRST, state: "unavailable" },
  ];
  const at = slots[1] + TOLERANCE + 1,
    s = summary(log, at);
  assert.equal(s.saved.length, 1);
  assert.equal(s.duplicate.length, 1);
  assert.equal(s.missed, 10);
  assert.equal(s.dueCount, 12);
  assert.equal(s.current, slots[2]);
  assert.equal(s.bytes, 999);
  assert.equal(dayProgress(log, at, 0)[0], "partial");
  assert.equal(dayProgress(log, at, 0)[1], "miss");
  assert.equal(dayProgress(log, at, 0)[2], "future");
  assert.equal(forPeriod(s.all, "terrace", 0).length, 1);
  assert.equal(forPeriod(s.all, "terrace", -2)[0].slot, 0);
  assert.equal(latestSaved(log, "terrace", slots[2])?.slot, FIRST);
  assert.equal(csvText(log, at).split("\r\n").length, 13);
  assert.equal(summary(log, LAST + TOLERANCE + 1).current, undefined);
  assert.equal(summary(log, LAST + TOLERANCE + 1).dueCount, 1575);
});
test("One week's retention with UTC daily expiry and review time", () => {
  const until = availableUntil(FIRST);
  assert.equal(new Date(until).toISOString(), "2024-01-23T00:00:00.000Z");
  assert(until > LAST);
  const e: Entry = { slot: FIRST, id: "terrace", at: FIRST, state: "saved" };
  assert(present(e, until - 1));
  assert(!present(e, until));
});
test("No local archive access or arbitrary image queries", async () => {
  assert(!enabled());
  assert.match(noStore["Cache-Control"], /private, no-store/);
  for (const q of [
    "id=unknown&t=0",
    "id=terrace&t=0&url=http://test",
    "id=terrace&t=0&id=ridge",
    "id=terrace&t=1",
    "id=..%2Foperator&t=0",
    "t=0&id=terrace",
    "id=terrace&t=0e9",
  ]) {
    const res = await serve(
      new Request("https://local.invalid/api/image?" + q),
    );
    assert.equal(res.status, 404);
    assert.match(res.headers.get("cache-control")!, /no-store/);
  }
});
