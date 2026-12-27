// Disposable family server for offline checks. Never inherit live credentials.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { createRecord } from "../scripts/family/credentials";

export const packed = (input: unknown) => "gz:" + gzipSync(JSON.stringify(input)).toString("base64");
async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  if (!address || typeof address === "string") throw new Error("No local test port.");
  return address.port;
}

export async function openServer(config: string, protect = true, expectRefusal = false) {
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const password = randomBytes(24).toString("base64url");
  const child = spawn(process.execPath, [".family/server.cjs"], {
    env: {
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(port),
      AVL_WALL_CONFIG: config,
      AVL_WALL_CONFIG_FILE: "",
      AVL_FAMILY_ACCESS: protect ? await createRecord(password) : "",
      ASHEVILLE_ORIGIN: origin,
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let diagnostic = "";
  child.stderr.on("data", (v) => {
    diagnostic += String(v).slice(0, 512);
  });
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const finished = once(child, "exit");
      child.kill("SIGTERM");
      await finished;
    }
  };
  try {
    for (let i = 0; i < 130; i++) {
      if (child.exitCode !== null) {
        if (
          expectRefusal &&
          child.exitCode !== 0 &&
          /AVL_FAMILY_ACCESS|wall configuration/.test(diagnostic)
        )
          return null;
        throw new Error("Local test server exited unexpectedly.");
      }
      const status = await fetch(origin + "/api/cameras", { signal: AbortSignal.timeout(1000) }).catch(
        () => null,
      );
      if (status) {
        await status.body?.cancel();
        if (expectRefusal) throw new Error("Server should have rejected the configuration.");
        return { origin, password, close };
      }
      await wait(100);
    }
    throw new Error("Local test server did not start.");
  } catch (e) {
    await close();
    throw e;
  }
}
