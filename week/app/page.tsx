"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  availableUntil,
  type Id,
  type Camera,
  type Entry,
} from "../lib/calendar";
import {
  type Info,
  statusURL,
  time,
  dayText,
  stamp,
  dateFmt,
  present,
  createView,
} from "../lib/view";
import { DayZip } from "./DayZip";
import { Photo, Credit, Viewer } from "./Photo";

function Landscape() {
  return (
    <svg
      viewBox="0 0 60 34"
      width="47"
      height="32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="39" cy="9" r="6" stroke="none" fill="currentColor" />
      <path d="m1 27 12-11 5 3L28 7l16 16 5-5 10 9M3 32l12-8 4 2 9-10 13 13 8-5 8 7M21 33l7-8 8 8" />
    </svg>
  );
}
const shortState = (e: Entry) =>
  ({
    unchanged: "Repeat",
    unavailable: "Unavailable",
    "expired-source": "Stale",
    saved: "Saved",
    missed: "Missed",
  })[e.state];
function CameraTile({
  c,
  sub,
  now,
  open,
  period,
}: {
  c: Camera;
  sub: Entry[];
  now: number;
  open: (e: Entry) => void;
  period: number;
}) {
  const saved = sub.filter((r) => present(r, now));
  const last = saved.at(-1),
    check = sub.at(-1);
  const expired = check && check.state === "saved" && !present(check, now);
  const issue = check && check.state !== "saved";
  const note = expired
    ? "Expired"
    : issue
      ? shortState(check)
      : last && (last.brightness ?? 255) < 20
        ? "Low light"
        : null;
  return (
    <article className="camera">
      <button
        className="poster"
        disabled={!last}
        onClick={() => last && open(last)}
        aria-label={"Open " + c.name + " in " + c.area}
      >
        {last ? (
          <Photo key={last.slot} e={last} c={c} />
        ) : (
          <span className="placeholder">
            {expired
              ? "Photo expired"
              : issue
                ? (check.reason ?? "No photo")
                : period === -2
                  ? "Awaiting test"
                  : "No photos yet"}
          </span>
        )}
        {last && (
          <span className="time">
            {dayText(last.at)} · {time(last.at)}
          </span>
        )}
        {note && <span className="flag">{note}</span>}
        {last && (
          <span className="expand" aria-hidden="true">
            ↗
          </span>
        )}
      </button>
      <div className="caption">
        <div className="line">
          <h3>{c.name}</h3>
          <span className="freq">{c.fast ? "15 min" : "Hourly"}</span>
        </div>
        <p>{c.area}</p>
        <div className="line footer">
          <Credit c={c} />
          <span>
            {saved.length} photo{saved.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
    </article>
  );
}
function Gallery({
  info,
  refresh,
  busy,
}: {
  info: Info;
  refresh: () => void;
  busy: boolean;
}) {
  const { log, status, now } = info;
  const {
    FIRST,
    LAST,
    starts,
    roster,
    planned,
    summary,
    forPeriod,
    dayProgress,
    csvText,
  } = useMemo(() => createView(info.plan), [info.plan]);
  const { demo } = info.plan;
  const s = useMemo(() => summary(log, now), [summary, log, now]);
  const fullDate = (t: number) =>
    dateFmt(t, { month: "long", day: "numeric", year: "numeric" });
  const fastNames = roster.filter((c) => c.fast).map((c) => c.name);
  const [scope, setScope] = useState<number | null>(null);
  const period = scope ?? (s.main.length === 0 ? -2 : -1);
  const [current, select] = useState<{ id: Id; t: number } | null>(null);
  const camera = roster.find((c) => c.id === current?.id);
  const picks = camera
    ? forPeriod(s.all, camera.id, period).filter((e) => present(e, now))
    : [];
  const [notes, setNotes] = useState(false);
  const labels = starts.map((start) => dateFmt(start, { weekday: "short" }));
  const issue = ["failed", "cancelled", "canceled", "unknown"].includes(status);
  const finished = !!log.run?.finished || status === "completed";
  const pending = now < FIRST;
  const healthy = status === "running" || status === "pending";
  const badge = issue
    ? status === "unknown"
      ? "Check status"
      : status
    : finished
      ? "Complete"
      : pending
        ? healthy
          ? log.run?.resumed
            ? "Scheduled"
            : "Starting"
          : "Testing"
        : healthy
          ? "Collecting"
          : "Waiting";
  const okTime = s.current && now >= s.current;
  const nextText = issue
    ? "Check the run in Vercel"
    : finished
      ? "Last batch · " + stamp(LAST) + " ET"
      : !healthy
        ? "Verifying the cameras"
        : s.current
          ? okTime
            ? "Capturing now"
            : "Next · " + stamp(s.current) + " ET"
          : "Finishing the week";
  const samples = s.all.filter((e) => e.slot === 0 && present(e, now)).length;
  const showCsv = () => {
    const url = URL.createObjectURL(
      new Blob([csvText(log, now)], { type: "text/csv" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "asheville-week.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <div className="bar hero">
        <div>
          <h1>A week in Asheville</h1>
          <p>
            {fullDate(FIRST)} – {fullDate(LAST)} <span>·</span> Eastern time
          </p>
        </div>
        <div className="run">
          <span className={"tag" + (issue ? " warn" : "")}>
            <i />
            {demo && !finished ? "Demo" : badge}
          </span>
          <p>{demo && !finished ? "Generated illustrations" : nextText}</p>
        </div>
      </div>
      <section className="week" aria-label="Week progress">
        <div className="bar metrics">
          <div>
            <strong>
              {s.saved.length.toLocaleString("en-US")}{" "}
              <span>/ {planned.toLocaleString("en-US")}</span>
            </strong>
            <span>Photos saved</span>
          </div>
          <div>
            <strong>{s.duplicate.length}</strong>
            <span>Repeats</span>
          </div>
          <div>
            <strong>{s.missed}</strong>
            <span>Missed</span>
          </div>
          <div>
            <strong>
              {(s.bytes / 1e6).toFixed(1)} <span>MB</span>
            </strong>
            <span>Image data</span>
          </div>
          <div className="report">
            <button className="btn" disabled={!s.dueCount} onClick={showCsv}>
              Export CSV ↓
            </button>
          </div>
        </div>
        <div className="days">
          {labels.map((label, i) => {
            const progress = dayProgress(log, now, i),
              start = starts[i];
            const day =
              log.batches[start]?.length ||
              progress.some((p) => p !== "future");
            return (
              <button
                key={i}
                disabled={!day}
                aria-pressed={period === i}
                onClick={() => setScope(i)}
                aria-label={"Photos for " + dayText(start)}
              >
                <span>
                  {label} <b>{dateFmt(start, { day: "numeric" })}</b>
                </span>
                <div className="ticks" aria-hidden="true">
                  {progress.map((type, k) => (
                    <i className={type} key={k} />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>
      <div className="bar tools">
        <div className="cluster">
          <button
            className="tab"
            aria-pressed={period === -1}
            onClick={() => setScope(-1)}
          >
            Latest
          </button>
          <button
            className="tab"
            aria-pressed={period === -2}
            onClick={() => setScope(-2)}
          >
            Test set · {samples}
          </button>
          {period >= 0 && <b>{dayText(starts[period])}</b>}
        </div>
        <div className="cluster">
          {period >= 0 && <DayZip key={period} period={period} info={info} />}
          <span className="checked">Checked {time(now)}</span>
          <button
            disabled={busy}
            className="round small"
            aria-label="Refresh"
            onClick={refresh}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7" />
            </svg>
          </button>
        </div>
      </div>
      {period === -2 && (
        <p className="hint">Test photos are excluded from weekly totals.</p>
      )}
      {period === -1 && !s.main.length && (
        <p className="hint">
          The first weekly photos are due {stamp(FIRST)}. Open the test set for
          a preview.
        </p>
      )}
      {s.main.some((e) => e.state === "saved" && !present(e, now)) && (
        <p className="hint">
          Some photos have expired. The totals include all successful captures.
        </p>
      )}
      <section className="grid" aria-label="Camera locations">
        {roster.map((c) => (
          <CameraTile
            key={c.id}
            c={c}
            sub={forPeriod(s.all, c.id, period)}
            now={now}
            period={period}
            open={(e) => select({ id: c.id, t: e.slot })}
          />
        ))}
      </section>
      {current && camera && picks.some((e) => e.slot === current.t) && (
        <Viewer
          c={camera}
          entries={picks}
          slot={current.t}
          close={() => select(null)}
          choose={(t) => select({ id: camera.id, t })}
        />
      )}
      <footer>
        <div className="bar">
          <button
            className="link"
            aria-expanded={notes}
            onClick={() => setNotes(!notes)}
          >
            How it works {notes ? "−" : "+"}
          </button>
          {info.runUrl && (
            <a href={info.runUrl} target="_blank" rel="noreferrer">
              Run details ↗
            </a>
          )}
        </div>
        {notes && (
          <div className="explanation">
            <p>
              <b>Photo times.</b> {roster.length}{" "}
              {roster.length === 1 ? "view" : "views"} from 7 am through 7 pm
              Eastern.{" "}
              {fastNames.length > 0 && (
                <>
                  Every 15 minutes for{" "}
                  {new Intl.ListFormat("en-US").format(fastNames)}.{" "}
                </>
              )}
              {fastNames.length < roster.length &&
                (fastNames.length
                  ? "Other views update hourly. "
                  : "Updated hourly. ")}
              Times show when images were retrieved. Camera feeds can lag.
            </p>
            <p>
              <b>Review.</b> Select a day or Latest, then open a photo to step
              through that camera. The bar for each day has 49 segments. Green
              means all photos arrived, gold means some arrived, red means none,
              and gray means pending.
            </p>
            <p>
              <b>Gaps.</b> Identical files count as repeats. Missed includes
              unavailable, blank and stale frames. Each tile shows its last
              saved photo. The CSV records individual attempts and credits.
              Select a day to save its available photos and credits as a ZIP on
              your device.
            </p>
            <p>
              <b>Retention.</b>{" "}
              {demo
                ? "The demo simulates a seven-day lifetime."
                : "Each photo has a seven-day lifetime."}{" "}
              Expiration is checked daily at midnight UTC. Save any photos you
              want to keep before {stamp(availableUntil(FIRST))} Eastern. Totals
              exclude the test set.
            </p>
          </div>
        )}
      </footer>
    </>
  );
}
export default function Page() {
  const [data, show] = useState<Info | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const r = await fetch(statusURL, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(22000),
      });
      if (!r.ok) throw Error();
      const val = await r.json();
      if (!val.log?.batches || !val.plan?.roster?.length) throw Error();
      show(val);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const i = setInterval(visible, 90000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(i);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  return (
    <main>
      <header className="bar brand">
        <div className="cluster">
          <Landscape />
          <span>Asheville Live</span>
        </div>
        <div className="cluster private">
          <svg
            width="14"
            height="16"
            viewBox="0 0 16 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <rect x="2" y="7" width="12" height="9" rx="2" />
            <path d="M5 7V5a3 3 0 0 1 6 0v2M8 10v3" />
          </svg>
          {data?.plan.demo ? "Illustrated sample" : "Private archive"}
        </div>
      </header>
      {error && (
        <div role="alert" className="trouble">
          Couldn’t refresh the archive.{" "}
          <button className="btn" onClick={() => location.reload()}>
            Reload and sign in
          </button>
        </div>
      )}
      {data ? (
        <Gallery info={data} refresh={refresh} busy={busy} />
      ) : !error ? (
        <p className="loading" role="status">
          Opening the archive…
        </p>
      ) : null}
    </main>
  );
}
