// Offline inventory only. No player, store, deployment or workflow is opened.
import {
  roster,
  publicPlan,
  FIRST,
  LAST,
  slots,
  due,
  key,
  planned,
} from "../lib/plan";
import { localDate } from "../lib/calendar";
const keys = new Set(slots.flatMap((t) => due(t).map((c) => key(c.id, t))));
if (keys.size !== planned) throw new Error("Image keys overlap.");
console.log(publicPlan.demo ? "Illustrated study" : "Configured study", {
  views: roster.length,
  everyQuarterHour: roster.filter((c) => c.fast).length,
  starts: localDate(FIRST),
  ends: localDate(LAST),
  batches: slots.length,
  photos: keys.size,
});
