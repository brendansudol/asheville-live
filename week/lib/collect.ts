import {
  source,
  due,
  latestSaved,
  onTime,
  TRIAL,
  type Id,
  type Entry,
} from "./plan";
import { CameraIssue, prepare, type Raw } from "./picture";
import { still } from "./stills";
import { batchPlayer } from "./players";
import { readArchive, storePicture, update } from "./store";

export async function capture(slot: number, retryMissing = false) {
  const now = Date.now();
  if (!onTime(slot, now)) return { saved: 0, skipped: true };
  const { log } = await readArchive();
  const existing = log.batches[slot] ?? [];
  if (existing.length && !retryMissing)
    return {
      saved: existing.filter((e) => e.state === "saved").length,
      skipped: false,
    };
  const players = batchPlayer();
  const save = async (id: Id, via: () => Promise<Raw>): Promise<Entry> => {
    const prior = existing.find((e) => e.id === id && e.state === "saved");
    if (prior) return prior;
    if (!onTime(slot, Date.now()))
      return { slot, id, at: Date.now(), state: "missed" };
    try {
      const raw = await via();
      const at = Date.now();
      const { entry, bytes } = await prepare(
        id,
        slot,
        at,
        raw,
        slot === TRIAL ? undefined : latestSaved(log, id, slot),
      );
      if (!bytes) return entry;
      try {
        return await storePicture(entry, bytes);
      } catch {
        return { slot, id, at, state: "unavailable", reason: "Storage issue" };
      }
    } catch (e) {
      return {
        id,
        slot,
        at: Date.now(),
        state: "unavailable",
        reason: e instanceof CameraIssue ? e.label : "Source unavailable",
      };
    }
  };
  const take = async (id: Id, video: boolean) => {
    if (!video) {
      let e = await save(id, () => still(id));
      if (
        e.state === "unavailable" &&
        e.reason !== "Storage issue" &&
        !e.reason?.includes("429") &&
        !e.reason?.includes("403")
      ) {
        await new Promise<void>((resolve) => setTimeout(resolve, 1700));
        e = await save(id, () => still(id));
      }
      return e;
    }
    const e = await save(id, () => players.image(id));
    if (
      e.state !== "unavailable" ||
      !source(id)?.still ||
      e.reason === "Storage issue"
    )
      return e;
    const preview = await save(id, () => still(id));
    return preview.state === "saved"
      ? preview
      : {
          ...e,
          reason:
            e.reason === "Source unavailable" &&
            preview.state === "expired-source"
              ? "Player down, old preview"
              : e.reason,
        };
  };
  const requested = due(slot);
  const photos = Promise.all(
    requested.filter((c) => !c.partner).map((c) => take(c.id, false)),
  );
  const films: Entry[] = [];
  try {
    // Reuse the process for just this batch. Each partner gets an empty browser context.
    for (const c of requested.filter((c) => c.partner))
      films.push(await take(c.id, true));
  } finally {
    await players.close();
  }
  const results = [...(await photos), ...films];
  const next = await update((a) => {
    const old = a.batches[slot] ?? [];
    a.batches[slot] = requested.map(
      (c) =>
        old.find((e) => e.id === c.id && e.state === "saved") ??
        results.find((e) => e.id === c.id)!,
    );
  });
  const saved = next.batches[slot].filter((e) => e.state === "saved").length;
  return { saved, skipped: false };
}
