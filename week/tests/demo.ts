// A loopback-only development entry. This file is excluded from Vercel.
import { createServer } from "node:http";
import next from "next";
import { still } from "./illustration";
import { PER_DAY, type Id } from "../lib/calendar";

import { sampleWeek } from "./fixtures";

const hostname = "127.0.0.1";
const port = 37942;
const origin = "http://" + hostname + ":" + port;

async function main() {
  if (process.env.VERCEL || process.env.NODE_ENV === "production")
    throw Error("The sample gallery runs only in local development.");
  // Keep a demo launch disconnected even if the parent shell has operator settings.
  for (const key of Object.keys(process.env))
    if (key.startsWith("AVL_WEEK_") || key.startsWith("BLOB_"))
      delete process.env[key];
  const pictures = new Map<string, Buffer>();
  const name = (id: Id, t: number) => id + "/" + t;
  const sample = sampleWeek(PER_DAY + 7, () => 0);
  delete sample.log.run;
  const entries = Object.values(sample.log.batches)
    .flat()
    .filter((entry) => entry.state === "saved");
  // Bound local image work and keep the demo independent of any store.
  for (let i = 0; i < entries.length; i += 4) {
    await Promise.all(
      entries.slice(i, i + 4).map(async (entry) => {
        const { data } = await still(entry.id, entry.slot);
        entry.bytes = data.length;
        pictures.set(name(entry.id, entry.slot), data);
      }),
    );
  }
  const app = next({ dev: true, hostname, port });
  await app.prepare();
  const render = app.getRequestHandler();
  const server = createServer((req, res) => {
    if (
      req.headers.host !== hostname + ":" + port ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.writeHead(403).end();
      return;
    }
    const url = new URL(req.url || "/", origin);
    res.setHeader("Cache-Control", "no-store");
    if (url.pathname === "/api/status" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(sample));
      return;
    }
    if (url.pathname === "/api/image" && req.method === "GET") {
      const bytes = pictures.get(
        url.searchParams.get("id") + "/" + url.searchParams.get("t"),
      );
      if (bytes) {
        res.setHeader("Content-Type", "image/webp");
        res.end(bytes);
        return;
      }
    }
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/.well-known/")
    ) {
      res.writeHead(404).end();
      return;
    }
    void render(req, res);
  });
  server.listen(port, hostname, () =>
    console.log("Local gallery with synthetic images", origin),
  );
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
