import "./isolated";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadStudy, calendarInput, validateStudy } from "../lib/settings";
import {
  createCalendar,
  localClock,
  localDate,
  DAY,
  TOLERANCE,
  slotsFor,
} from "../lib/calendar";
import { createView } from "../lib/view";
import { sampleInput } from "../lib/sample";
import { enabled } from "../lib/store";
import { publicPlan } from "../lib/plan";

const first = Date.UTC(2024, 11, 29, 12);
const input = {
  version: 1,
  name: "example-week",
  first,
  controlOpens: first - 3600000,
  views: [
    {
      id: "trail",
      area: "North",
      name: "Trail",
      provider: "Local example",
      url: "https://example.org/trail",
      fast: true,
      still: "https://g1.ipcamlive.com/example.jpg",
      maxAgeMinutes: 30,
    },
    {
      id: "park",
      area: "Park",
      name: "View",
      provider: "Example Lodge",
      url: "https://example.org/lodge",
      fast: false,
      hls: "https://stream.resortcams.com/test/playlist.m3u8",
      still: "https://preview.resortcams.com/test.jpg",
      preview: true,
      credit: "https://example.org/credit",
    },
  ],
};
test("the sample remains disconnected even in a project with storage settings", () => {
  assert.ok(publicPlan.demo);
  assert.deepEqual(publicPlan, sampleInput);
  Object.assign(process.env, {
    VERCEL: "1",
    VERCEL_ENV: "production",
    VERCEL_PROJECT_ID: "prj_Sample",
    AVL_WEEK_EXPECTED_PROJECT: "prj_Sample",
    AVL_WEEK_EXPECTED_STORE: "store_Sample",
    BLOB_STORE_ID: "store_Sample",
  });
  assert.ok(!enabled());
});
test("a custom plan projects only viewer metadata and covers year rollover", async (t) => {
  const fileRoot = await mkdtemp(join(tmpdir(), "study-check-"));
  t.after(() => rm(fileRoot, { recursive: true, force: true }));
  const path = join(fileRoot, "test.json");
  const raw = JSON.stringify(input);
  await writeFile(path, raw, { mode: 0o600 });
  const study = loadStudy({ AVL_WEEK_CONFIG: raw });
  assert.deepEqual(study, loadStudy({ AVL_WEEK_CONFIG_FILE: path }));
  const info = calendarInput(study);
  assert.ok(!info.demo);
  assert.doesNotMatch(
    JSON.stringify(info),
    /maxAgeMinutes|still|preview|m3u8|controlOpens|hls|embed|example-week/,
  );
  assert.equal(info.roster[1].credit, input.views[1].credit);
  const { starts, slots, planned, due, FIRST, LAST, dayProgress, forPeriod } =
    createView(info);
  assert.equal(FIRST, first);
  assert.equal(localDate(LAST), "2025-01-04");
  assert.equal(planned, 343 + 91);
  assert.deepEqual(slotsFor(starts), slots);
  assert.deepEqual(
    due(slots[1]).map((c) => c.id),
    ["trail"],
  );
  assert.equal(due(slots[0]).length, 2);
  assert.equal(due(slots[0] + 1).length, 0);
  const entry = {
    slot: FIRST,
    at: FIRST,
    id: "trail",
    state: "saved" as const,
  };
  const log = {
    version: 1 as const,
    updated: FIRST,
    batches: { [FIRST]: [entry] },
  };
  assert.equal(dayProgress(log, FIRST + TOLERANCE, 0)[0], "partial");
  assert.deepEqual(forPeriod([entry], entry.id, 0), [entry]);
  assert.equal(forPeriod([entry], entry.id, 1).length, 0);
});
test("07:00 to 19:00 Eastern stays fixed across both changes of clock", () => {
  for (const [first, gap] of [
    [Date.UTC(2024, 2, 8, 12), 23],
    [Date.UTC(2024, 10, 1, 11), 25],
  ]) {
    const { daySlots, slots, starts, dayNumber, planned } = createCalendar({
      ...sampleInput,
      first,
    });
    assert.equal(planned, 1575);
    assert.equal(starts[2] - starts[1], gap * 3600000);
    assert.equal(new Set(slots).size, 343);
    for (let i = 0; i < 7; i++) {
      const day = daySlots(i);
      assert.equal(day.length, 49);
      assert.equal(localClock(day[0]), "0700");
      assert.equal(localClock(day[48]), "1900");
      assert.ok(
        day.every(
          (t) =>
            dayNumber(t) === i && localDate(t) === localDate(first + i * DAY),
        ),
      );
    }
  }
});
test("source settings cannot inject extra slots, redirect players or silently fall back to a demo", () => {
  for (const change of [
    { name: "../folder" },
    { version: 2 },
    { first: first - 3600000 },
    { controlOpens: first },
    { views: [] },
    { views: [input.views[0], input.views[0]] },
    { views: Array(10).fill(input.views[0]) },
    { secret: "should-never-be-logged" },
    { slots: [first] },
  ])
    assert.throws(
      () => validateStudy({ ...input, ...change }),
      (e) =>
        e instanceof Error && !e.message.includes("should-never-be-logged"),
    );
  for (const change of [
    { url: "http://bad.example" },
    { name: "=SUM(A1:A20)" },
    { still: undefined },
    { still: "https://localhost/photo" },
    { still: "https://i.ytimg.com.forged.example/foo" },
    { still: "https://g1.ipcamlive.com/photo?token=demo" },
    { hls: "https://stream.resortcams.com/sample.m3u8?DVR" },
    { embed: "https://user:pw" + "@" + "opencctv.org/embed/0" },
    { maxAgeMinutes: -1 },
    {
      hls: "https://stream.resortcams.com/demo.m3u8",
      embed: "https://opencctv.org/embed/0",
    },
  ])
    assert.throws(() =>
      validateStudy({ ...input, views: [{ ...input.views[0], ...change }] }),
    );
  assert.throws(() => loadStudy({ AVL_WEEK_CONFIG: "invalid" }));
  assert.throws(() => loadStudy({ AVL_WEEK_CONFIG_FILE: "relative" }));
  assert.throws(() =>
    loadStudy({ AVL_WEEK_CONFIG: "{}", AVL_WEEK_CONFIG_FILE: "/other" }),
  );
});
