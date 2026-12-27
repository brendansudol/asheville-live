import { DAY, DAYS, PER_DAY, TRIAL, ttlDays, slotsFor } from "./timing";
export * from "./timing";
export type Id = string;
export interface Camera {
  id: Id;
  name: string;
  area: string;
  provider: string;
  url: string;
  credit?: string;
  fast: boolean;
  partner: boolean;
}
export type CalendarInput = { first: number; roster: Camera[]; demo: boolean };
export const availableUntil = (t: number) =>
  (Math.floor(t / DAY) + ttlDays + 1) * DAY;
export const isHourly = (t: number) => t === TRIAL || t % 3600000 === 0;
export const iso = (t: number) => new Date(t).toISOString();
const local = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
function parts(t: number) {
  return Object.fromEntries(
    local.formatToParts(t).map((part) => [part.type, part.value]),
  );
}
export function localDate(t: number) {
  const { year, month, day } = parts(t);
  return year + "-" + month + "-" + day;
}
export function localClock(t: number) {
  const { hour, minute } = parts(t);
  return hour + minute;
}

// The clock changes overnight in spring and autumn. Each day still starts
// at 07:00 Eastern, even when the UTC offsets of two dates differ.
export function dayStarts(first: number) {
  if (first % 3600000 !== 0 || localClock(first) !== "0700")
    throw new Error("Choose 7 am Eastern for the first slot.");
  return Array.from({ length: DAYS }, (_, i) => {
    const guess = first + i * DAY;
    return guess + (7 - Number(parts(guess).hour)) * 3600000;
  });
}

export function createCalendar(input: CalendarInput) {
  const { first: FIRST, roster } = input;
  const starts = dayStarts(FIRST);
  const slots = slotsFor(starts);
  const LAST = slots[slots.length - 1];
  const times = new Set(slots);
  const permittedSlot = (n: number) => n === TRIAL || times.has(n);
  const dayNumber = (t: number) => starts.findLastIndex((start) => start <= t);
  const camera = (id: string) => roster.find((c) => c.id === id);
  const due = (t: number): readonly Camera[] =>
    permittedSlot(t) ? roster.filter((c) => c.fast || isHourly(t)) : [];
  const planned = slots.reduce((n, t) => n + due(t).length, 0);
  const daySlots = (i: number) => slots.slice(i * PER_DAY, (i + 1) * PER_DAY);
  return {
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
    daySlots,
  };
}

export type Kind =
  | "saved"
  | "unchanged"
  | "expired-source"
  | "unavailable"
  | "missed";
export type Method = "still" | "player" | "preview";
export interface Entry {
  id: Id;
  at: number;
  slot: number;
  state: Kind;
  method?: Method;
  expires?: number;
  width?: number;
  height?: number;
  bytes?: number;
  modified?: number;
  brightness?: number;
  contrast?: number;
  hash?: string;
  reason?: string;
  sameAs?: number;
}
export type Archive = {
  version: 1;
  run?: {
    id: string;
    started: number;
    resumed?: number;
    playerReady?: boolean;
    finished?: number;
  };
  batches: Record<string, Entry[]>;
  updated: number;
};
export function emptyArchive(): Archive {
  return { version: 1, batches: {}, updated: 0 };
}
export function latestSaved(log: Archive, id: Id, before: number) {
  const times = Object.keys(log.batches)
    .map(Number)
    .filter((t) => t < before)
    .sort((a, b) => b - a);
  for (const t of times) {
    const e = log.batches[t]?.find((e) => e.id === id && e.state === "saved");
    if (e) return e;
  }
}
