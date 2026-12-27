// The durable workflow needs only seven absolute start times and this
// deterministic arithmetic. Never import configuration or storage here.
export const QUARTER = 15 * 60_000,
  DAY = 86_400_000,
  DAYS = 7,
  PER_DAY = 49;
export const TOLERANCE = 8 * 60_000,
  TRIAL = 0,
  ttlDays = 7;
export function slotsFor(starts: readonly number[]) {
  return starts.flatMap((start) =>
    Array.from({ length: PER_DAY }, (_, i) => start + i * QUARTER),
  );
}
