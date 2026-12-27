import { sleep, getWorkflowMetadata } from "workflow";
import { slotsFor, DAYS, TOLERANCE } from "../lib/timing";
import { collectSlot, record } from "./steps";

// One invocation, a fixed set of absolute times and a hard stop. No rolling schedule.
// Only tiny counts return to the durable event log. Camera pixels never enter it.
export async function oneWeek(starts: number[]) {
  "use workflow";
  if (starts.length !== DAYS) throw new Error("Expected seven dates");
  const slots = slotsFor(starts);
  const { workflowRunId } = getWorkflowMetadata();
  console.log("Starting the seven-day study");
  await record(workflowRunId, "started");
  await sleep("20s");
  await record(workflowRunId, "resumed");
  let images = 0,
    missed = 0;
  for (const slot of slots) {
    if (Date.now() > slot + TOLERANCE) {
      missed++;
      continue;
    }
    if (slot > Date.now()) await sleep(new Date(slot));
    try {
      const result = await collectSlot(slot);
      images += result.saved;
      if (result.skipped) missed++;
    } catch {
      missed++;
    }
  }
  await record(workflowRunId, "finished");
  return { images, missed };
}
