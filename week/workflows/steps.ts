import { capture } from "../lib/collect";
import { update } from "../lib/store";
import { checkPlayer } from "../lib/players";
import { slots, partnerIds } from "../lib/plan";

export async function record(
  id: string,
  kind: "started" | "resumed" | "finished",
) {
  "use step";
  console.log("Study", kind);
  const playerReady =
    kind === "resumed" && partnerIds.length
      ? await checkPlayer().catch(() => false)
      : undefined;
  if (kind === "resumed") console.log("Playback on worker", playerReady);
  await update((log) => {
    if (log.run && log.run.id !== id)
      throw Error("Different run already owns the archive");
    log.run ??= { id, started: Date.now() };
    if (kind !== "started") log.run[kind] ??= Date.now();
    if (kind === "resumed") log.run.playerReady = playerReady;
  });
  return true;
}
export async function collectSlot(t: number) {
  "use step";
  if (!slots.includes(t)) throw Error("Unplanned time");
  console.log("Starting batch", t);
  try {
    const r = await capture(t);
    console.log("Batch complete", t, r.saved);
    return r;
  } catch {
    throw Error("Private store temporarily unavailable");
  }
}
collectSlot.maxRetries = 2;
