import { registerWall } from "../src/data/runtime";
import { settings } from "../src/data";
import { createServer } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { Hub } from "./traffic/hub";
import { localRequest } from "./traffic/access";

// This launcher is deliberately separate from the hosted Next.js routes.
function flag(...names: string[]) {
  const index = process.argv.findIndex((v) => names.includes(v));
  if (index >= 0) return process.argv[index + 1];
}
async function run() {
  const dev = process.argv.includes("--dev");
  const hostname = "127.0.0.1";
  const port = Number(
    flag("-p", "--port") ?? process.env.PORT ?? process.env.ASHEVILLE_PORT ?? (dev ? 3000 : 37619),
  );
  const requested = flag("-H", "--hostname");
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    (requested && requested !== hostname && requested !== "localhost")
  )
    throw new Error("Use a loopback host and a port between 1024 and 65535.");
  const enabled =
    !settings.demo &&
    process.env.ASHEVILLE_VIDEO !== "0" &&
    !process.env.VERCEL &&
    process.env.NEXT_PUBLIC_HOSTED !== "1";
  registerWall(settings);
  const app = next({ dev, hostname, port });
  await app.prepare();
  const handle = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();
  const hub = new Hub();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 20000, perMessageDeflate: false });
  const server = createServer((req, res) => {
    if (!localRequest(req, port)) {
      res.writeHead(403).end();
      return;
    }
    if (req.url === "/api/traffic" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      res.end(JSON.stringify({ enabled }));
      return;
    }
    void handle(req, res);
  });
  server.on("upgrade", (req, socket, head) => {
    if (!localRequest(req, port, true)) return socket.destroy();
    if (enabled && req.url === "/api/traffic/live") {
      wss.handleUpgrade(req, socket, head, (ws) => hub.attach(ws));
      return;
    }
    if (dev && req.url?.startsWith("/_next/")) return void upgrade(req, socket, head);
    socket.destroy();
  });
  server.listen(port, hostname, () =>
    console.log(
      "Asheville Live  http://" + hostname + ":" + port + (enabled ? "  ·  Local video enabled" : ""),
    ),
  );
  const stop = async () => {
    server.close();
    wss.close();
    await hub.close();
    await app.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
void run().catch((error) => {
  console.error(error);
  process.exit(1);
});
