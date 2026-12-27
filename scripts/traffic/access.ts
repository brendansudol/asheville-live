import type { IncomingMessage } from "node:http";
export function localRequest(request: IncomingMessage, port: number, upgrade = false) {
  const { host, origin } = request.headers;
  if (!host || (host !== "127.0.0.1:" + port && host !== "localhost:" + port)) return false;
  if (request.socket.remoteAddress !== "127.0.0.1") return false;
  if (upgrade || origin !== undefined) return origin === "http://" + host;
  return true;
}
