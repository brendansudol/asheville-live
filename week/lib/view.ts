import {
  type Archive,
  type Entry,
  type Id,
  type CalendarInput,
  createCalendar,
  TOLERANCE,
  availableUntil,
} from "./calendar";
export type Info = {
  plan: CalendarInput;
  runUrl?: string;
  log: Archive;
  status: string;
  now: number;
};
export const dateFmt = (t: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    ...options,
  }).format(t);
export const time = (t: number) =>
  dateFmt(t, { hour: "numeric", minute: "2-digit" }).replace(
    /\s?(AM|PM)$/i,
    (s) => " " + s.trim().toLowerCase(),
  );
export const dayText = (t: number) =>
  dateFmt(t, { month: "short", day: "numeric" });
export const stamp = (t: number) => dayText(t) + " · " + time(t);
const illustrated = process.env.STUDY_EXAMPLES === "1";
export const statusURL = illustrated
  ? "/illustrations/status.json"
  : "/api/status";
export const imageURL = (entry: Entry) =>
  illustrated
    ? `/illustrations/${entry.id}-${entry.slot}.webp`
    : "/api/image?id=" + entry.id + "&t=" + entry.slot;
export const present = (e: Entry, now: number) =>
  e.state === "saved" && now < (e.expires ?? availableUntil(e.at));
export function createView(input: CalendarInput) {
  const calendar = createCalendar(input);
  const { slots, due, daySlots, dayNumber } = calendar;
  function summary(log: Archive, now: number) {
    const all = Object.values(log.batches)
      .flat()
      .sort((a, b) => a.slot - b.slot);
    const main = all.filter((e) => e.slot > 0);
    const saved = main.filter((e) => e.state === "saved"),
      duplicate = main.filter((e) => e.state === "unchanged");
    const elapsed = slots.filter((t) => log.batches[t] || t + TOLERANCE < now);
    const dueCount = elapsed.reduce((n, t) => n + due(t).length, 0);
    const missed = dueCount - saved.length - duplicate.length;
    const current = slots.find((t) => t + TOLERANCE >= now && !log.batches[t]);
    return {
      all,
      main,
      saved,
      duplicate,
      missed,
      dueCount,
      current,
      bytes: saved.reduce((n, e) => n + (e.bytes ?? 0), 0),
    };
  }
  function forPeriod(all: Entry[], id: Id, period: number) {
    return all.filter(
      (e) =>
        e.id === id &&
        (period === -2
          ? e.slot === 0
          : period === -1
            ? e.slot > 0
            : e.slot > 0 && dayNumber(e.slot) === period),
    );
  }
  function dayProgress(log: Archive, now: number, i: number) {
    const day = daySlots(i);
    return day.map((t) => {
      const list = log.batches[t];
      if (!list) return t + TOLERANCE < now ? "miss" : "future";
      const good = list.filter((e) => e.state === "saved").length;
      return good === due(t).length
        ? "complete"
        : good > 0
          ? "partial"
          : "miss";
    });
  }
  function csvText(log: Archive, now: number) {
    const rows: (number | string)[][] = [
      [
        "view",
        "credit",
        "source",
        "slot_utc",
        "retrieved_utc",
        "source_modified_utc",
        "status",
        "method",
        "width",
        "height",
        "bytes",
        "brightness",
        "contrast",
        "note",
      ],
    ];
    const iso = (n?: number) => (n ? new Date(n).toISOString() : "");
    for (const t of slots) {
      if (!log.batches[t] && t + TOLERANCE >= now) continue;
      for (const c of due(t)) {
        const e = log.batches[t]?.find((r) => r.id === c.id);
        rows.push([
          c.name,
          c.provider,
          c.url,
          iso(t),
          iso(e?.at),
          iso(e?.modified),
          e?.state ?? "missed",
          e?.method ?? "",
          e?.width ?? "",
          e?.height ?? "",
          e?.bytes ?? "",
          e?.brightness ?? "",
          e?.contrast ?? "",
          e?.reason ?? "",
        ]);
      }
    }
    return rows
      .map((row) =>
        row.map((s) => '"' + String(s).replaceAll('"', '""') + '"').join(","),
      )
      .join("\r\n");
  }
  return { ...calendar, summary, dayProgress, forPeriod, csvText };
}
