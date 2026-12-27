"use client";
import { useEffect, useState, useRef } from "react";
import { type Entry, type Camera } from "../lib/calendar";
import { stamp, imageURL } from "../lib/view";

export function Photo({ e, c }: { e: Entry; c: Camera }) {
  const [missing, setMissing] = useState(false);
  const [attempt, refresh] = useState(0);
  return missing ? (
    <span className="placeholder">Image unavailable</span>
  ) : (
    <img
      key={attempt}
      alt={c.name + " · " + stamp(e.at)}
      src={imageURL(e)}
      onError={() => {
        if (attempt < 1) refresh(1);
        else setMissing(true);
      }}
    />
  );
}

export function Credit({ c }: { c: Camera }) {
  return (
    <span className="credit">
      {c.url.startsWith("sample://") ? (
        c.provider
      ) : (
        <a href={c.url} target="_blank" rel="noopener noreferrer">
          {c.provider} ↗
        </a>
      )}
      {c.credit && (
        <>
          {" "}
          ·{" "}
          <a href={c.credit} target="_blank" rel="noopener noreferrer">
            OpenCCTV ↗
          </a>
        </>
      )}
    </span>
  );
}

export function Viewer({
  c,
  entries,
  slot,
  close,
  choose,
}: {
  c: Camera;
  entries: Entry[];
  slot: number;
  close: () => void;
  choose: (t: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const index = entries.findIndex((e) => e.slot === slot),
    entry = entries[index];
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el?.close();
      document.body.style.overflow = "";
    };
  }, []);
  if (!entry) return null;
  const move = (delta: number) => {
    const next = entries[index + delta];
    if (next) choose(next.slot);
  };
  return (
    <dialog
      ref={ref}
      aria-labelledby="camera-title"
      onCancel={close}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") move(1);
        if (e.key === "ArrowLeft") move(-1);
      }}
    >
      <article>
        <header className="bar">
          <div>
            <h2 id="camera-title">{c.name}</h2>
            <p>{c.area}</p>
          </div>
          <button className="round" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="detail">
          <Photo key={entry.slot} e={entry} c={c} />
        </div>
        <div className="bar detail-controls">
          <div>
            <strong>
              {entry.slot === 0 ? "Test · " : ""}
              {stamp(entry.at)} ET
            </strong>
            <p>
              {entry.width} × {entry.height} ·{" "}
              {Math.round((entry.bytes ?? 0) / 1000)} kB ·{" "}
              {entry.method === "player"
                ? "Video frame"
                : entry.method === "preview"
                  ? "Publisher preview"
                  : "Publisher still"}
            </p>
          </div>
          <div className="cluster">
            <button
              className="round"
              aria-label="Previous photo"
              disabled={index === 0}
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <span className="mono">
              {index + 1} / {entries.length}
            </span>
            <button
              className="round"
              aria-label="Next photo"
              disabled={index === entries.length - 1}
              onClick={() => move(1)}
            >
              ›
            </button>
            <a
              className="btn"
              href={imageURL(entry)}
              download={
                c.id +
                "-" +
                new Date(entry.at).toISOString().replaceAll(":", "-") +
                ".webp"
              }
            >
              Save image
            </a>
          </div>
        </div>
        <div className="bar attribution">
          <Credit c={c} />
          <span>
            {entry.modified
              ? "Source updated " + stamp(entry.modified) + " ET"
              : "Time shown is when we retrieved the frame."}
          </span>
        </div>
      </article>
    </dialog>
  );
}
