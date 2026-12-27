import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { configureAccess, returnView } from "../scripts/family/access";
import { Credentials, createRecord } from "../scripts/family/credentials";

const password = randomBytes(20).toString("hex");
const record = createRecord(password);
const host = "wall.example.org";

test("a missing or corrupt secret never opens a hosted wall", () => {
  const demo = { AVL_LOCAL_DEMO: "1", AVL_IN_CONTAINER: "1" };
  assert.equal(configureAccess(demo), null);
  assert.equal(configureAccess({}), null);
  for (const env of [
    { AVL_IN_CONTAINER: "1" },
    { ...demo, VERCEL: "1" },
    { ...demo, VERCEL_ENV: "production" },
    { AVL_FAMILY_ACCESS: "invalid" },
  ])
    assert.throws(() => configureAccess(env), /AVL_FAMILY_ACCESS/);
});

test("a session is private, signed and host-bound, and survives a change of worker", async () => {
  const credentials = new Credentials(await record);
  const second = new Credentials(await record);
  const future = new Credentials(await createRecord(password));
  const now = Date.now();
  const issued = credentials.issue(host, true, now);
  const key = issued.split(";")[0];
  assert.match(issued, /^__Host-avl-view=/);
  for (const flag of ["Secure", "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=31536000"])
    assert.ok(issued.includes(flag));
  assert.doesNotMatch(issued, /Domain=/i);
  assert.ok(!issued.includes(password) && !(await record).includes(password));
  assert.notEqual(issued, credentials.issue(host, true, now));
  assert.ok(second.accepts(host, "app=1; " + key, now + 86400000));
  assert.ok(!second.accepts(host, key, now + 365 * 86400000));
  assert.ok(!second.accepts("test." + host, key, now));
  assert.ok(!future.accepts(host, key, now));
  assert.ok(!credentials.accepts(host, key + "; " + key));
  assert.ok(!credentials.accepts(host, key.slice(0, -1) + (key.endsWith("a") ? "b" : "a")));
  const short = credentials.issue(host, false, now);
  assert.doesNotMatch(short, /Max-Age|Expires/);
  assert.ok(credentials.accepts(host, short.split(";")[0], now));
  assert.ok(!credentials.accepts(host, short.split(";")[0], now + 86400000));
});

test("return to a local camera or map after unlock without copying access information", () => {
  assert.equal(returnView("/traffic"), "/traffic");
  assert.equal(returnView("/screen?camera=nc-64001"), "/screen?camera=nc-64001");
  assert.equal(
    returnView("/?view=map&pin=hilltop&_vercel_share=demo&password=demo"),
    "/?view=map&pin=hilltop",
  );
  assert.equal(returnView("/?q=%22%3E%3Cbutton%3E"), "/?q=%22%3E%3Cbutton%3E");
  for (const input of [
    "//example.com/",
    "https://example.com/",
    "/\\host",
    "/api/roads/live",
    "/lock",
    "/access",
  ])
    assert.equal(returnView(input), null);
});

test("the HTTP gate protects every resource and overrides public caching", async (t) => {
  const gate = configureAccess({ AVL_FAMILY_ACCESS: await record })!;
  let served = 0;
  const server = createServer((req, res) => {
    if (gate.handled(req, res)) return;
    served++;
    res
      .writeHead(200, {
        "Cache-Control": "public, max-age=240",
        "Vercel-CDN-Cache-Control": "public, s-maxage=900",
      })
      .end("camera-data");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const site = "http://127.0.0.1:" + addr.port;
  const get = (path: string, cookie = "") => fetch(site + path, { headers: { cookie } });
  const post = (body: URLSearchParams, origin = site, path = "/access") =>
    fetch(site + path, { body, method: "POST", headers: { origin }, redirect: "manual" });
  const form = (pw: string) =>
    new URLSearchParams({ password: pw, next: "/?view=map&pin=hilltop", remember: "on" });
  for (const [view, action] of [
    ["/", "Open camera wall"],
    ["/traffic", "Open camera wall"],
    ["/?view=map", "Open map"],
    ["/?camera=hilltop", "View camera"],
    ["/screen?camera=nc-64001", "View camera"],
  ]) {
    const r = await get(view);
    const html = await r.text();
    assert.ok(html.includes('<label for="password">Password</label>'));
    assert.match(html, /type="password" id="password" name="password" autocomplete="current-password"/);
    assert.ok(html.includes('<button id="submit" type="submit">' + action));
    assert.doesNotMatch(html, /family and friends/i);
    assert.ok(!html.includes("camera-data") && !html.includes(password));
    assert.match(r.headers.get("content-security-policy")!, /frame-ancestors 'none'/);
  }
  for (const path of [
    "/api/cameras",
    "/api/frame?id=nc-64001",
    "/api/roads/live",
    "/api/roads/status",
    "/_next/static/x.js",
    "/river.html",
  ])
    assert.equal((await get(path)).status, 401);
  assert.equal((await post(form(password), "https://other.invalid")).status, 403);
  assert.equal((await post(form(password), "https://other.invalid", "/lock")).status, 403);
  assert.equal((await post(form("x".repeat(17000)))).status, 400);
  const denied = await post(form("invalid"));
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get("set-cookie"), null);
  const retryPage = await denied.text();
  assert.match(retryPage, /aria-invalid="true" aria-describedby="issue"/);
  assert.match(retryPage, /id="issue" role="alert">Incorrect password/);
  assert.match(retryPage, /name="next" value="\/\?view=map&amp;pin=hilltop"/);
  assert.equal(served, 0);
  const success = await post(form(password));
  assert.equal(success.status, 303);
  assert.equal(success.headers.get("location"), "/?view=map&pin=hilltop");
  const cookie = success.headers.get("set-cookie")!.split(";")[0];
  const feed = await get("/api/frame?id=nc-64001", cookie);
  assert.equal(await feed.text(), "camera-data");
  assert.equal(feed.headers.get("cache-control"), "private, no-store");
  assert.equal(feed.headers.get("vercel-cdn-cache-control"), "no-store");
  assert.equal((await get("/api/frame?id=nc-64001")).status, 401);
  const lock = await post(new URLSearchParams(), site, "/lock");
  assert.match(lock.headers.get("set-cookie")!, /Max-Age=0/);
  for (let i = 0; i < 8; i++) assert.equal((await post(form(""))).status, 401);
  const limited = await post(form(password));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal(served, 1);
});
