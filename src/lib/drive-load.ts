// Shared by the Node entry and Next's independently bundled frame handler.
// The deployment can have multiple workers. The cooldown is per worker.
const root = globalThis as typeof globalThis & { ashevilleDriveUntil?: number };

export function coolDown(retryAfter?: string | null, now = Date.now()) {
  const raw = retryAfter?.trim();
  const end = raw && /^\d+$/.test(raw) ? now + Number(raw) * 1000 : Date.parse(raw ?? "");
  root.ashevilleDriveUntil = Math.max(
    root.ashevilleDriveUntil ?? 0,
    Number.isFinite(end) && end > now ? end : now + 65_000,
  );
  return root.ashevilleDriveUntil;
}

export function driveWait(now = Date.now()) {
  return Math.max(0, (root.ashevilleDriveUntil ?? 0) - now);
}
