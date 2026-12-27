import sharp from "sharp";
import { createHash } from "node:crypto";
import { source, type Method, type Entry, type Id } from "./plan";
export type Raw = { data: Buffer; method: Method; modified?: number };
export type Picture = { entry: Entry; bytes?: Buffer };
export class CameraIssue extends Error {
  constructor(public label: string) {
    super(label);
  }
}
export function sourceIsOld(id: Id, now: number, modified?: number) {
  if (modified === undefined) return false;
  // The publisher's Last-Modified time is a freshness hint, not a shutter timestamp.
  const age = now - modified;
  return age > (source(id)?.maxAgeMinutes ?? 13) * 60_000 || age < -5 * 60_000;
}
export async function prepare(
  id: Id,
  slot: number,
  at: number,
  raw: Raw,
  previous?: Entry,
): Promise<Picture> {
  const { method, data, modified } = raw;
  const base = { id, slot, at, modified, method };
  if (sourceIsOld(id, at, modified))
    return {
      entry: { ...base, state: "expired-source", reason: "Old source time" },
    };
  const opts = { limitInputPixels: 18_000_000, failOn: "warning" } as const;
  const info = await sharp(data, opts).metadata();
  if (
    !info.width ||
    !info.height ||
    info.width < 480 ||
    info.height < 270 ||
    info.width / info.height < 1.1 ||
    info.width / info.height > 2.6
  )
    throw new CameraIssue("Small or invalid image");
  const {
    data: bytes,
    info: { width, height },
  } = await sharp(data, opts)
    .rotate()
    .resize({
      width: 1920,
      height: 1440,
      fit: "inside",
      withoutEnlargement: true,
    })
    .removeAlpha()
    .webp({ quality: 87, effort: 3 })
    .toBuffer({ resolveWithObject: true });
  if (bytes.length > 2_500_000) throw new CameraIssue("Frame too large");
  const pixels = await sharp(bytes)
    .resize(104, 64, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer();
  let sum = 0,
    squares = 0;
  for (const n of pixels) {
    sum += n;
    squares += n * n;
  }
  const mean = sum / pixels.length,
    brightness = Math.round(mean),
    contrast = Math.round(
      Math.sqrt(Math.max(0, squares / pixels.length - mean * mean)),
    );
  const hash = createHash("sha256").update(bytes).digest("hex");
  const meta = { ...base, width, height, hash, brightness, contrast };
  if (contrast < 2)
    return { entry: { ...meta, state: "unavailable", reason: "Blank image" } };
  if (previous?.hash === hash)
    return {
      entry: {
        ...meta,
        state: "unchanged",
        sameAs: previous.slot,
        reason: "Identical to prior image",
      },
    };
  return { entry: { ...meta, bytes: bytes.length, state: "saved" }, bytes };
}
