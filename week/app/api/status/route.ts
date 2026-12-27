import { runDetailsUrl } from "../../../lib/bindings";
import { getRun } from "workflow/api";
import { enabled, readArchive, noStore } from "../../../lib/store";
import { publicPlan, emptyArchive } from "../../../lib/plan";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!enabled())
      return Response.json(
        { error: "Archive disconnected" },
        { status: 503, headers: noStore },
      );
    const { log } = await readArchive();
    let status = "preparing";
    if (log.run?.finished) status = "completed";
    else if (log.run)
      try {
        status = await getRun(log.run.id).status;
      } catch {
        status = "unknown";
      }
    // No store paths, signed URLs, fingerprints or access keys enter the browser.
    const data = JSON.parse(
      JSON.stringify(log, (k, v) => (k === "hash" ? undefined : v)),
    ) as ReturnType<typeof emptyArchive>;
    return Response.json(
      {
        plan: publicPlan,
        log: data,
        status,
        now: Date.now(),
        runUrl: runDetailsUrl(process.env, log.run?.id),
      },
      { headers: noStore },
    );
  } catch {
    return Response.json(
      { error: "Cannot read archive" },
      { status: 503, headers: noStore },
    );
  }
}
