// Only server entry points import this module. The gallery receives publicPlan
// over the authenticated, no-store status API, never the source configuration.
import {
  createCalendar,
  localDate,
  localClock,
  TRIAL,
  TOLERANCE,
  type Id,
} from "./calendar";
import { loadStudy, calendarInput } from "./settings";
export * from "./calendar";

export const study = loadStudy(process.env);
export const publicPlan = calendarInput(study);
export const {
  FIRST,
  LAST,
  starts,
  slots,
  roster,
  permittedSlot,
  dayNumber,
  camera,
  due,
  planned,
} = createCalendar(publicPlan);
export const RUN = study.name;
export const controlOpens = study.controlOpens;
export const partnerIds = roster.filter((c) => c.partner).map((c) => c.id);
export const source = (id: Id) => study.views.find((c) => c.id === id);
export const onTime = (t: number, now: number) =>
  t === TRIAL
    ? now >= controlOpens && now < FIRST
    : permittedSlot(t) && now >= t && now <= t + TOLERANCE;
export function key(id: Id, t: number) {
  if (!due(t).some((c) => c.id === id)) throw Error("Unplanned camera or time");
  const time = t === TRIAL ? "startup" : localDate(t) + "/" + localClock(t);
  return RUN + "/images/" + time + "/" + id + ".webp";
}
