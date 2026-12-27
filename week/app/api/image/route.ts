import { camera, due, availableUntil, controlOpens } from "../../../lib/plan";
import { enabled, noStore, readImage } from "../../../lib/store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const missing = () => new Response(null, { status: 404, headers: noStore });
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("id"),
    t = q.get("t");
  if (
    !id ||
    !t ||
    ![...q.keys()].every((k) => k === "id" || k === "t") ||
    q.size !== 2 ||
    !/^([0-9]{13}|0)$/.test(t)
  )
    return missing();
  const slot = Number(t),
    c = camera(id);
  if (
    !enabled() ||
    !c ||
    !due(slot).some((x) => x.id === c.id) ||
    slot > Date.now() ||
    Date.now() >= availableUntil(slot || controlOpens)
  )
    return missing();
  try {
    const res = await readImage(c.id, slot);
    if (!res) return missing();
    return new Response(res.stream, {
      headers: {
        ...noStore,
        "Content-Type": "image/webp",
        "Content-Length": String(res.blob.size),
        "Content-Disposition":
          'inline; filename="' + c.id + "-" + (slot || "startup") + '.webp"',
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: noStore });
  }
}
