import { emptyArchive, type Id } from "../lib/calendar";
import { sampleCalendar, sampleInput } from "../lib/sample";
const { FIRST, due, slots } = sampleCalendar;

// Every view except Western horizon succeeds after the test set. This exercises partial batches.
export function sampleWeek(n: number, size: (id: Id, t: number) => number) {
  const log = emptyArchive();
  log.run = {
    id: "wrun_fixture",
    started: FIRST - 10000,
    resumed: FIRST - 500,
  };
  for (const t of [0, ...slots.slice(0, n)]) {
    log.batches[t] = due(t).map((c) => ({
      slot: t,
      id: c.id,
      state: t === 0 || c.id !== "horizon" ? "saved" : "unavailable",
      at: (t || FIRST - 1800000) + 200,
      method: "still",
      width: 896,
      height: 504,
      bytes: size(c.id, t),
    }));
  }
  return {
    plan: sampleInput,
    now: n ? slots[n - 1] + 72000 : FIRST - 10000,
    status: n >= slots.length ? "completed" : "running",
    log,
  };
}
