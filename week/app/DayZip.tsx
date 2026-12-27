"use client";
import { useRef, useEffect, useState } from "react";
import { createCalendar, localDate, localClock } from "../lib/calendar";
import { imageURL, present, type Info } from "../lib/view";

export function DayZip({ period, info }: { period: number; info: Info }) {
  const [count, setCount] = useState<number | null>(null);
  const [error, report] = useState(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const { starts, roster, dayNumber } = createCalendar(info.plan);
  const start = starts[period];
  const entries = Object.values(info.log.batches)
    .flat()
    .filter(
      (e) => e.slot > 0 && dayNumber(e.slot) === period && present(e, info.now),
    );
  const n = entries.length;
  async function save() {
    if (stop.current) {
      stop.current.abort();
      return;
    }
    const handle = new AbortController();
    stop.current = handle;
    setCount(0);
    report(false);
    try {
      const { zipSync, strToU8 } = await import("fflate");
      const files: Record<string, Uint8Array> = {};
      const meta = entries.map((e) => {
        const name =
          e.id +
          "/" +
          localClock(e.slot).replace(/^(..)(..)$/, "$1-$2") +
          ".webp";
        const c = roster.find((c) => c.id === e.id)!;
        return {
          name,
          place: c.name,
          area: c.area,
          credit: c.provider,
          url: c.url,
          directory: c.credit,
          retrieved: new Date(e.at).toISOString(),
          ...e,
        };
      });
      const date = localDate(start);
      files["photos.json"] = strToU8(
        JSON.stringify(
          { date, timezone: "America/New_York", entries: meta },
          null,
          2,
        ),
      );
      let done = 0,
        index = 0;
      async function next() {
        while (index < n) {
          const i = index++;
          const e = entries[i];
          const res = await fetch(imageURL(e), {
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.any([
              handle.signal,
              AbortSignal.timeout(25000),
            ]),
          });
          if (
            !res.ok ||
            !res.headers.get("content-type")?.startsWith("image/webp")
          )
            throw Error();
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (bytes.length !== e.bytes) throw Error();
          files[meta[i].name] = bytes;
          setCount(++done);
        }
      }
      await Promise.all([next(), next(), next(), next()]);
      if (handle.signal.aborted) return;
      const out = zipSync(files, { level: 0 });
      const href = URL.createObjectURL(
        new Blob([out.buffer as ArrayBuffer], { type: "application/zip" }),
      );
      const a = document.createElement("a");
      a.href = href;
      a.download = "asheville-" + date + ".zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    } catch {
      if (!handle.signal.aborted) report(true);
    } finally {
      handle.abort();
      stop.current = null;
      setCount(null);
    }
  }
  return (
    <button className="btn" disabled={!n} onClick={save}>
      {count !== null
        ? "Cancel · " + count + "/" + n
        : error
          ? "ZIP failed · Retry"
          : "Save day ↓"}
    </button>
  );
}
