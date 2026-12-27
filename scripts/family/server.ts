import { registerWall } from "../../src/data/runtime";
import { settings } from "../../src/data";
// One HTTP server and one origin. The public protocol is a small set of
// catalog IDs, never a page URL, browser control, or arbitrary stream.
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import next from "next";
import { WebSocketServer } from "ws";
import { roadPath } from "../../src/lib/road-wire";
import { sameSite } from "./protocol";
import { Room } from "./room";
import { configureAccess } from "./access";

async function start() {
  const access = configureAccess(process.env);
  const container = process.env.AVL_IN_CONTAINER === "1";
  if (container) mkdirSync("/tmp/asheville-next-cache", { recursive: true, mode: 0o700 });
  const hostname = container ? "0.0.0.0" : "127.0.0.1";
  const port = Number(process.env.PORT ?? (container ? 80 : 37800));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const { config } = JSON.parse(readFileSync(".next/required-server-files.json", "utf8"));
  if (config?.env?.NEXT_PUBLIC_ROAD_WALL !== "1")
    throw new Error("Build the web wall with npm run build:family first.");
  if (!access && !settings.demo)
    throw new Error("Set AVL_FAMILY_ACCESS before using a configured wall.");
  registerWall(settings);
  const app = next({ dev: false, hostname, port, conf: config });
  await app.prepare();
  const nextRequest = app.getRequestHandler();
  const room = new Room();
  const hub = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1536 });
  const server = createServer((req, res) => {
    if (access?.handled(req, res)) return;
    if (req.url === "/api/access" && req.method === "HEAD") {
      res.writeHead(access ? 204 : 200, { "Cache-Control": "no-store" }).end();
      return;
    }
    if (req.url === roadPath) {
      res.writeHead(426, { "Cache-Control": "no-store", Upgrade: "websocket" }).end();
      return;
    }
    if (req.url === "/api/roads/status") {
      const body = JSON.stringify({ mode: "web", ...room.stats() });
      res
        .writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
        })
        .end(body);
      return;
    }
    void nextRequest(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  server.on("upgrade", (req, socket, head) => {
    if (
      req.method !== "GET" ||
      req.url !== roadPath ||
      (access && !access.authorized(req)) ||
      !sameSite(req.headers.origin, req.headers.host, process.env.ASHEVILLE_ORIGIN)
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    hub.handleUpgrade(req, socket, head, (ws) => room.attach(ws));
  });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    server.close();
    hub.close();
    setTimeout(() => process.exit(1), 14500).unref();
    await room.close();
    await app.close();
    process.exit(0);
  };
  process.once("SIGTERM", () => void stop());
  process.once("SIGINT", () => void stop());
  server.listen(port, hostname, () => console.log("Asheville Live • web wall on port " + port));
}

void start().catch((err: unknown) => {
  console.error(
    "Web wall startup failed",
    err instanceof Error ? err.message.split("\n")[0] : "unknown error",
  );
  process.exitCode = 1;
});
