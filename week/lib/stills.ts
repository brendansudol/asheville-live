import { CameraIssue, type Raw } from "./picture";
import { study, source, type Id } from "./plan";
export const stills: Partial<Record<Id, string>> = Object.fromEntries(
  study.views.flatMap((c) => (c.still ? [[c.id, c.still]] : [])),
);
const iphost =
  /^https:\/\/s[0-9]+[.]ipcamlive[.]com\/streams(?:_storage)?\/[a-zA-Z0-9_-]+\/snapshot[.]jpg$/;
export const allowedRedirect = (s: string) => iphost.test(s);
async function readImage(response: Response) {
  const max = 5_000_000;
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(jpeg|webp|png)\b/i.test(
      response.headers.get("content-type") ?? "",
    ) ||
    Number(response.headers.get("content-length")) > max
  ) {
    await response.body?.cancel();
    throw new CameraIssue("Image unavailable (" + response.status + ")");
  }
  const stream = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const r = await stream.read();
      if (r.done) break;
      total += r.value.byteLength;
      if (total > max) {
        await stream.cancel();
        throw new CameraIssue("Source too large");
      }
      chunks.push(r.value);
    }
  } finally {
    stream.releaseLock();
  }
  if (total < 500) throw new CameraIssue("Empty source");
  return Buffer.concat(chunks, total);
}

export async function still(id: Id): Promise<Raw> {
  const view = source(id);
  const src = view?.still;
  if (!src) throw new CameraIssue("No current still");
  const opts = {
    headers: {
      Accept: "image/jpeg, image/webp, image/png",
      "User-Agent": "Asheville Live/1.0 (private photo study)",
    },
    signal: AbortSignal.timeout(11000),
    redirect: "manual",
    cache: "no-store",
  } as const;
  let r = await fetch(src, opts);
  if (r.status === 302 && new URL(src).hostname === "g1.ipcamlive.com") {
    const dest = new URL(r.headers.get("location") ?? "", src);
    await r.body?.cancel();
    if (!allowedRedirect(dest.href))
      throw new CameraIssue("Unrecognized image host");
    r = await fetch(dest, opts);
  }
  const t = Date.parse(r.headers.get("last-modified") ?? "");
  return {
    data: await readImage(r),
    modified: Number.isFinite(t) ? t : undefined,
    method: view.preview ? "preview" : "still",
  };
}
