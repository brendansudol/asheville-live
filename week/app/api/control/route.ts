import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { timingSafeEqual } from "node:crypto";
import { oneWeek } from "../../../workflows/week";
import { capture } from "../../../lib/collect";
import {
  RUN,
  starts,
  roster,
  FIRST,
  TRIAL,
  onTime,
  controlOpens,
} from "../../../lib/plan";
import {
  enabled,
  readArchive,
  verifyExpiration,
  noStore,
} from "../../../lib/store";
export const runtime = "nodejs";
export const maxDuration = 240;
export const dynamic = "force-dynamic";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noStore });
}
function authorized(r: Request) {
  const token = process.env.AVL_WEEK_OPERATOR;
  if (!token || token.length < 40 || r.headers.has("origin")) return false;
  const input = Buffer.from(r.headers.get("x-study-operator") ?? "");
  const secret = Buffer.from(token);
  return input.length === secret.length && timingSafeEqual(input, secret);
}
export async function POST(r: Request) {
  if (!authorized(r)) return reply({}, 404);
  if (!enabled()) return reply({ error: "storage unavailable" }, 503);
  const now = Date.now();
  const action = r.headers.get("x-study-action");
  if (now < controlOpens || now >= FIRST)
    return reply({ error: "The setup window has closed" }, 410);
  try {
    if (action === "check" && onTime(TRIAL, now)) {
      if ((await readArchive()).log.run) return reply({}, 409);
      const progress = await capture(TRIAL, true);
      const expiry = await verifyExpiration(
        (await readArchive()).log.batches[TRIAL] ?? [],
      );
      return reply({
        progress: { ...progress, expiry },
        setup: (await readArchive()).log.batches[TRIAL]?.map(
          ({ id, method, state, width, height, reason }) => ({
            id,
            method,
            state,
            width,
            height,
            reason,
          }),
        ),
      });
    }
    if (action !== "start") return reply({}, 404);
    const { log } = await readArchive();
    if (log.run) return reply({ id: log.run.id, existing: true });
    if (
      log.batches[TRIAL]?.filter((e) => e.state === "saved").length !==
      roster.length
    )
      return reply({ error: "A storage check must pass first" }, 409);
    await verifyExpiration(log.batches[TRIAL]);
    try {
      const w = await start(oneWeek, [starts], {
        hook: { token: RUN, minRetention: "10 days" },
        experimental_retention: 0,
      });
      return reply({ id: w.runId }, 202);
    } catch (error) {
      if (HookConflictError.is(error))
        return reply({ id: error.conflictingRunId, existing: true });
      console.warn(
        "Workflow preflight",
        error instanceof Error ? error.name : "failed",
      );
      return reply({ error: "Start unconfirmed" }, 503);
    }
  } catch (e) {
    console.warn("Calibration failed", e instanceof Error ? e.name : "storage");
    return reply({ error: "Could not verify the private archive" }, 503);
  }
}
