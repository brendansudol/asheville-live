import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import onHeaders from "on-headers";
import { Credentials, forget } from "./credentials";
import { renderDoor } from "./door";
import { sameSite } from "./protocol";

const allowed = new Set([
  "view",
  "saved",
  "type",
  "order",
  "category",
  "bbox",
  "cameras",
  "layout",
  "q",
  "pin",
  "camera",
]);
const maxBody = 16384;

// A return path can only ever be one of the three views. Rebuild the query
// so old invitations, credentials and arbitrary redirect parameters disappear.
export function returnView(input: string) {
  const [path, query] = input.split(/\?(.*)/s, 2);
  if (!["/", "/traffic", "/screen", "/traffic/", "/screen/"].includes(path)) return null;
  const params = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(query)) {
    if (allowed.has(key)) params.set(key, value);
  }
  return (path.replace(/\/$/, "") || "/") + (params.size ? "?" + params : "");
}

// Cap both work and memory. These are local guards per live instance, so a
// strong shared passphrase is still necessary. Store no persistent IP log.
class Attempts {
  private buckets = new Map<string, { until: number; count: number }>();
  private running = 0;
  start(address: string) {
    const now = Date.now();
    if (this.running >= 3) return 3;
    if (this.buckets.size >= 1024) {
      for (const [ip, item] of this.buckets) if (item.until <= now) this.buckets.delete(ip);
      if (this.buckets.size >= 1024 && !this.buckets.has(address)) return 60;
    }
    let item = this.buckets.get(address);
    if (!item || item.until <= now) {
      item = { until: now + 60000, count: 0 };
      this.buckets.set(address, item);
    }
    if (item.count >= 8) return Math.ceil((item.until - now) / 1000);
    item.count++;
    this.running++;
    return 0;
  }
  finish(address: string, ok: boolean) {
    this.running--;
    if (ok) this.buckets.delete(address);
  }
}

function door(res: ServerResponse, target: string, status = 200, remember = true, retry = 0) {
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src data:; style-src 'nonce-" +
      nonce +
      "'; script-src 'nonce-" +
      nonce +
      "'",
  );
  if (retry) res.setHeader("Retry-After", String(retry));
  res.writeHead(status).end(renderDoor({ nonce, target, remember, retry, error: status === 401 }));
}

async function form(req: IncomingMessage) {
  if (
    !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers["content-type"] ?? "") ||
    Number(req.headers["content-length"]) > maxBody
  )
    return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export class FamilyAccess {
  private attempts = new Attempts();
  constructor(
    private credentials: Credentials,
    private vercel: boolean,
  ) {}

  authorized(req: IncomingMessage) {
    return this.credentials.accepts(req.headers.host, req.headers.cookie);
  }

  private async unlock(req: IncomingMessage, res: ServerResponse) {
    const data = await form(req);
    if (!data || data.getAll("password").length !== 1) {
      res.writeHead(400).end();
      return;
    }
    const target = returnView(data.get("next") ?? "") ?? "/";
    const remember = data.get("remember") === "on";
    const forwarded = this.vercel && req.headers["x-vercel-forwarded-for"];
    const ip =
      typeof forwarded === "string"
        ? forwarded.split(",")[0].trim()
        : (req.socket.remoteAddress ?? "unknown");
    const retry = this.attempts.start(ip);
    if (retry) return door(res, target, 429, remember, retry);
    let ok = false;
    try {
      ok = await this.credentials.check(data.get("password")!.trim());
    } finally {
      this.attempts.finish(ip, ok);
    }
    if (!ok) return door(res, target, 401, remember);
    res
      .writeHead(303, {
        "Set-Cookie": this.credentials.issue(req.headers.host!, remember),
        Location: target,
      })
      .end();
  }

  // This runs before the Next.js request handler, including static resources.
  // 'upgrade' does not traverse the HTTP handler, so check it separately.
  handled(req: IncomingMessage, res: ServerResponse): boolean {
    onHeaders(res, function () {
      // Next.js sets its own cache policy immediately before writing. Always
      // override even its explicit s-maxage values and image CDN headers.
      this.setHeader("Cache-Control", "private, no-store");
      this.setHeader("CDN-Cache-Control", "no-store");
      this.setHeader("Vercel-CDN-Cache-Control", "no-store");
      this.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
      this.setHeader("X-Content-Type-Options", "nosniff");
      this.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    });
    const url = req.url ?? "/";
    if (url === "/access" || url === "/lock") {
      if (
        req.method !== "POST" ||
        !sameSite(req.headers.origin, req.headers.host, process.env.ASHEVILLE_ORIGIN) ||
        (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
      ) {
        res.writeHead(403).end();
      } else if (url === "/lock") {
        res.writeHead(204, { "Set-Cookie": forget }).end();
      } else {
        void this.unlock(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
      }
      return true;
    }
    if (this.authorized(req)) return false;
    const view = returnView(url);
    if (view && (req.method === "GET" || req.method === "HEAD")) door(res, view);
    else res.writeHead(401).end();
    return true;
  }
}

export function configureAccess(env: Readonly<Record<string, string | undefined>>) {
  const vercel = !!(env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL);
  if (env.AVL_FAMILY_ACCESS) return new FamilyAccess(new Credentials(env.AVL_FAMILY_ACCESS), vercel);
  // The non-container server listens on loopback. Docker demos must opt in
  // explicitly and publish the port only on localhost. Never on Vercel.
  if (!vercel && (env.AVL_IN_CONTAINER !== "1" || env.AVL_LOCAL_DEMO === "1")) return null;
  throw new Error("Set AVL_FAMILY_ACCESS before starting the hosted wall.");
}
