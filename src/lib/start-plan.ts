// A rolling window, not a burst at the minute boundary. Simulating the same
// schedule for the pending entries lets the wall show a useful estimated wait.
export function schedule(
  starts: readonly number[],
  count: number,
  now: number,
  blockedUntil = 0,
  gap = 1700,
  interval = 65000,
  limit = 8,
) {
  const history = starts.slice(-limit);
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const next = Math.max(
      now,
      blockedUntil,
      history.length ? history[history.length - 1] + gap : 0,
      history.length >= limit ? history[history.length - limit] + interval : 0,
    );
    result.push(next);
    history.push(next);
  }
  return result;
}
