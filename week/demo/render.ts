import { PER_DAY } from "../lib/calendar";
import { still } from "./illustration";
import { sampleWeek } from "./fixtures";

// Fixed, fictional inputs only. The preview and the local demo share pixels,
// captions, time slots and byte counts, including the simulated outage.
export async function renderExample() {
  const pictures = new Map<string, Buffer>();
  const sample = sampleWeek(PER_DAY + 7, () => 0);
  delete sample.log.run;
  const entries = Object.values(sample.log.batches)
    .flat()
    .filter((entry) => entry.state === "saved");
  for (let i = 0; i < entries.length; i += 4) {
    await Promise.all(
      entries.slice(i, i + 4).map(async (entry) => {
        const { data } = await still(entry.id, entry.slot);
        entry.bytes = data.length;
        pictures.set(`${entry.id}-${entry.slot}.webp`, data);
      }),
    );
  }
  return { sample, pictures };
}
