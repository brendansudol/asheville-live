import { coolDown, driveWait } from "./drive-load";
import sharp from "sharp";
import type { Camera, FrameSize } from "./model";

export const maxBytes = 4_000_000;
export class FrameUnavailable extends Error {}

async function boundedImage(response: Response) {
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(jpeg|png|webp)\b/i.test(response.headers.get("content-type") ?? "") ||
    Number(response.headers.get("content-length")) > maxBytes
  ) {
    await response.body?.cancel();
    throw new FrameUnavailable("invalid frame");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new FrameUnavailable("oversize");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}

const variants = {
  thumb: { width: 288, quality: 75 },
  preview: { width: 680, quality: 81 },
  full: { width: 1920, quality: 89 },
} satisfies Record<FrameSize, { width: number; quality: number }>;

// Coalesce previews for a shared link, including concurrent cold starts.
// A short per-camera cache bounds repeat work on a warm container.
type Sample = Awaited<ReturnType<typeof loadFrame>>;
const previews = new Map<string, { expires: number; sample: Promise<Sample> }>();

export async function getFrame(camera: Camera, size: FrameSize = "preview") {
  if (process.env.NEXT_PUBLIC_ROAD_WALL !== "1" || camera.provider !== "NCDOT" || size === "full")
    return loadFrame(camera, size);
  const id = camera.id + ":" + size;
  const recent = previews.get(id);
  if (recent && recent.expires > Date.now()) return recent.sample;
  const sample = loadFrame(camera, size);
  previews.set(id, { expires: Date.now() + 45000, sample });
  try {
    return await sample;
  } catch (error) {
    // Skip repeated attempts while a public camera is unavailable.
    previews.set(id, { expires: Date.now() + 12000, sample });
    throw error;
  }
}

async function loadFrame(camera: Camera, size: FrameSize) {
  const { feed } = camera;
  if (feed.kind === "external" || !feed.frame) throw new FrameUnavailable("no image");
  // The route passes a catalog object, never a URL supplied by the request.
  const options: RequestInit = {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(8500),
    headers: {
      Accept: "image/jpeg, image/png, image/webp",
      "User-Agent": "Ridgeline/1.2 (Asheville camera directory)",
    },
  };
  const frame = size === "full" && feed.fullFrame ? feed.fullFrame : feed.frame;
  if (camera.provider === "NCDOT" && driveWait() > 0) throw new FrameUnavailable("busy");
  let response = await fetch(frame, options);
  if (camera.provider === "NCDOT" && response.status === 429)
    coolDown(response.headers.get("retry-after"));
  // Some park cameras briefly serve an empty image while a new photograph is being written.
  if (feed.fullFrame && response.ok && response.headers.get("content-length") === "0") {
    await response.body?.cancel();
    response = await fetch(frame === feed.frame ? feed.fullFrame : feed.frame, options);
  }
  // IPCamLive hands clients off to a numbered CDN host. Don't follow any other redirect.
  if (response.status === 302 && new URL(frame).hostname === "g1.ipcamlive.com") {
    await response.body?.cancel();
    const target = new URL(response.headers.get("location") ?? "", frame);
    if (
      !/^https:\/\/s[0-9]+[.]ipcamlive[.]com\/streams(?:_storage)?\/[a-zA-Z0-9_-]+\/snapshot[.]jpg$/.test(
        target.href,
      )
    )
      throw new FrameUnavailable("unexpected CDN");
    response = await fetch(target, options);
  }
  const raw = await boundedImage(response);
  // DriveNC returns a generic PNG with HTTP 200 for a disabled video. Active views are JPEG.
  if (
    camera.provider === "NCDOT" &&
    response.headers.get("content-type")?.includes("png") &&
    !response.headers.get("last-modified")
  ) {
    throw new FrameUnavailable("no camera signal");
  }
  const modified = Date.parse(response.headers.get("last-modified") ?? "");
  const image = sharp(raw, { limitInputPixels: 20_000_000, failOn: "warning" });
  const { width = 0, height = 0 } = await image.metadata();
  if (width < 240 || height < 120) throw new FrameUnavailable("placeholder");
  const variant = variants[size];
  const buffer = await image
    .resize({ width: variant.width, withoutEnlargement: true })
    .webp({ quality: variant.quality, effort: 2 })
    .toBuffer();
  return { buffer, modified: Number.isFinite(modified) ? modified : null, checked: Date.now() };
}

export function cacheHeaders(seconds: number) {
  return {
    "Cache-Control": `public, max-age=${Math.min(seconds, 30)}, must-revalidate`,
    "Vercel-CDN-Cache-Control": `public, s-maxage=${seconds}, stale-while-revalidate=15`,
  };
}
