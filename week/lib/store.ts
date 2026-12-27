import { privateStoreOrigin } from "./bindings";
import {
  get,
  put,
  head,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  RUN,
  study,
  emptyArchive,
  key,
  ttlDays,
  availableUntil,
  type Entry,
  type Archive,
} from "./plan";
export const noStore = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  "Vercel-CDN-Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, noarchive",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const prefix = RUN + "/";
const meta = prefix + "index.json";
const writeOptions = {
  access: "private",
  addRandomSuffix: false,
  cacheControlMaxAge: 60,
  ttlDays,
} as const;
export const enabled = () =>
  !study.demo && Boolean(privateStoreOrigin(process.env));
function requireStore() {
  if (!enabled()) throw Error("Archive disconnected");
}
export async function readArchive() {
  requireStore();
  const res = await get(meta, {
    access: "private",
    useCache: false,
    abortSignal: AbortSignal.timeout(11000),
  });
  if (!res) return { log: emptyArchive() };
  if (res.statusCode !== 200 || res.blob.size > 2200000)
    throw Error("Invalid manifest");
  const log = (await new Response(res.stream).json()) as Archive;
  if (log.version !== 1 || !log.batches) throw Error("Unknown archive type");
  return { log };
}
export async function update(change: (log: Archive) => void) {
  requireStore();
  let attempt = 0;
  while (true) {
    // A compressed GET can have a weak HTTP ETag. For conditional writes take
    // the canonical storage tag first, then read the latest un-cached body.
    // A change in between fails ifMatch, so the next try merges fresh data.
    const old = await head(meta, {
      abortSignal: AbortSignal.timeout(9500),
    }).catch((err) => {
      if (err instanceof BlobNotFoundError) return undefined;
      throw err;
    });
    const etag = old?.etag;
    const { log } = await readArchive();
    if (old && !log.updated) throw Error("Missing archive body");
    change(log);
    log.updated = Date.now();
    try {
      await put(meta, JSON.stringify(log), {
        ...writeOptions,
        contentType: "application/json",
        ...(etag
          ? { allowOverwrite: true, ifMatch: etag }
          : { allowOverwrite: false }),
        abortSignal: AbortSignal.timeout(13000),
      });
      return log;
    } catch (err) {
      if (++attempt >= 3)
        throw Error(
          err instanceof BlobPreconditionFailedError
            ? "The archive changed during the update"
            : "Could not commit the archive",
        );
      await new Promise((r) => setTimeout(r, 240 * attempt));
    }
  }
}
export async function readImage(id: Entry["id"], slot: number) {
  requireStore();
  const res = await get(key(id, slot), {
    access: "private",
    useCache: false,
    abortSignal: AbortSignal.timeout(13000),
  });
  if (
    res?.statusCode !== 200 ||
    res.blob.contentType !== "image/webp" ||
    res.blob.size > 2_500_000
  )
    return null;
  return res;
}
export async function verifyExpiration(entries: Entry[]) {
  requireStore();
  const expiry = new Set<string>();
  let count = 0;
  for (const e of entries) {
    if (e.state !== "saved") continue;
    const result = await head(key(e.id, e.slot), {
      abortSignal: AbortSignal.timeout(7500),
    });
    if (
      new URL(result.url).origin !== privateStoreOrigin(process.env) ||
      result.size !== e.bytes ||
      result.expiresAt?.getTime() !==
        availableUntil(result.uploadedAt.getTime())
    )
      throw Error("Unexpected archive storage policy");
    count++;
    expiry.add(result.expiresAt.toISOString());
  }
  const index = await head(meta, { abortSignal: AbortSignal.timeout(7500) });
  if (index.expiresAt?.getTime() !== availableUntil(index.uploadedAt.getTime()))
    throw Error("Index expiration was not confirmed");
  return {
    files: count,
    dates: Array.from(expiry),
    indexExpiry: index.expiresAt.toISOString(),
  };
}
export async function storePicture(e: Entry, image: Buffer): Promise<Entry> {
  requireStore();
  if (e.state !== "saved" || e.bytes !== image.length)
    throw Error("Invalid capture");
  try {
    const saved = await put(key(e.id, e.slot), image, {
      ...writeOptions,
      allowOverwrite: false,
      contentType: "image/webp",
      abortSignal: AbortSignal.timeout(18000),
    });
    return { ...e, expires: saved.expiresAt?.getTime() };
  } catch {
    // A step that stops after upload but before commit can recover the original image.
    const previous = await readImage(e.id, e.slot);
    if (!previous) throw Error("Write unavailable");
    const bytes = Buffer.from(
      await new Response(previous.stream).arrayBuffer(),
    );
    const info = await sharp(bytes).metadata();
    return {
      id: e.id,
      slot: e.slot,
      at: previous.blob.uploadedAt.getTime(),
      state: "saved",
      width: info.width,
      height: info.height,
      bytes: bytes.length,
      hash: createHash("sha256").update(bytes).digest("hex"),
    };
  }
}
