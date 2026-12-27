import { roads } from "../../src/data/roads";
import { headerLength, roadLimit, type RequestView } from "../../src/lib/road-wire";

const roadIds = new Set(roads.map((r) => r[0]));

export function isCameraNumber(id: unknown): id is number {
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 && id < 65536 && roadIds.has(id);
}

export function parseWatch(value: unknown): RequestView | null {
  if (typeof value !== "object" || !value) return null;
  const watch = value as Partial<RequestView>;
  if (
    watch.type !== "watch" ||
    !Array.isArray(watch.ids) ||
    watch.ids.length > roadLimit ||
    !watch.ids.every(isCameraNumber) ||
    new Set(watch.ids).size !== watch.ids.length ||
    !(watch.focus === null || (isCameraNumber(watch.focus) && watch.ids.includes(watch.focus))) ||
    Object.keys(watch).some((key) => !["type", "focus", "ids"].includes(key))
  )
    return null;
  return { type: "watch", ids: watch.ids, focus: watch.focus };
}

export function packet(id: number, type: 0 | 1, data: Buffer) {
  const frame = Buffer.allocUnsafe(data.byteLength + headerLength);
  frame.writeUInt16BE(id);
  frame[2] = type;
  data.copy(frame, headerLength);
  return frame;
}

// Same origin only. In production HTTPS is required. An optional canonical
// origin overrides internal hostnames when a hosting platform rewrites Host.
export function sameSite(origin?: string, host?: string, canonical?: string) {
  if (!origin || !host) return false;
  try {
    const u = new URL(origin);
    if (u.origin !== origin) return false;
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && loopback)) return false;
    return canonical ? origin === canonical : u.host === host.toLowerCase();
  } catch {
    return false;
  }
}
