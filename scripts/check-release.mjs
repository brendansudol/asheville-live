// Review Git's index by default. Pass --history to check every reachable
// revision and commit identity. Diagnostics omit file contents and identities.
import { execFileSync } from "node:child_process";
import { extname, basename } from "node:path";
import { readFileSync } from "node:fs";
const git = (...args) => execFileSync("git", args, { maxBuffer: 8 * 1024 * 1024 });
const lines = (...args) =>
  git(...args)
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .filter(Boolean);
const history = process.argv.includes("--history");
const seen = new Set(),
  failures = new Set();
const textExtensions = new Set([".ts", ".tsx", ".mjs", ".json", ".css", ".md", ".svg"]);
const configs = new Set([
  "Dockerfile",
  ".dockerignore",
  ".gitignore",
  ".prettierignore",
  ".prettierrc",
  ".vercelignore",
  "LICENSE",
  ".env.example",
]);
const folders =
  /^(?:week\/)?(?:\.vercel|\.local|node_modules|\.next|\.git|photos|captures|public\/illustrations|dist|test-results|playwright-report|app\/\.well-known)\//;
const signals = [
  ["packed configuration", /gz:H4sI[A-Za-z0-9/+]{25,}/],
  ["access record", /\bv1\.[A-Za-z0-9_-]{100,}/],
  [
    "sensitive file",
    /\b(?:AVL_FAMILY_ACCESS|AVL_WEEK_OPERATOR|AVL_WALL_CONFIG|AVL_WEEK_CONFIG|BLOB_READ_WRITE_TOKEN)=[A-Za-z\d_+/.-]{14,}/,
  ],
  ["private object", /[\w-]{7,}\.private\.blob\.vercel-storage\.com\//],
  ["private key", /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
  [
    "credential",
    /\b(?:gh[pousr]_|github_pat_|vercel_blob_rw_|sk-(?:proj-)?|AKIA|ASIA)[A-Za-z0-9_-]{16,}/i,
  ],
  [
    "access grant",
    /[?&](?:_vercel_share|x-vercel-protection-bypass|access_token|signature|api_key|password|token)=[^&\s"']{6,}/i,
  ],
  ["signed token", /\beyJ[\w-]{9,}\.[\w-]{12,}\.[\w-]{12,}/],
  ["deployment identifier", /\b(?:team|prj|store|wrun|dpl)_[a-z\d_-]{13,}/i],
  ["deployed hostname", /[\w-]+\.vercel\.app\b/i],
  ["local path", /(?:\/Users\/|\/private\/var\/|\/var\/folders\/|[A-Z]:\\Users\\|\/home\/\w+\/)/],
  ["embedded media", /data:(image|video|audio)\/[\w+.-]+;base64,/i],
  ["credentials in URL", /https?:\/\/[^/\s"']+:[^/\s"']+@/],
  ["contact address", /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i],
];
const envKeys = new Map([
  [
    ".env.example",
    [
      "AVL_WALL_CONFIG_FILE",
      "AVL_WALL_CONFIG",
      "AVL_FAMILY_ACCESS",
      "ASHEVILLE_ORIGIN",
      "AVL_FUNCTION_SECONDS",
    ],
  ],
  [
    "week/.env.example",
    [
      "AVL_WEEK_CONFIG_FILE",
      "AVL_WEEK_CONFIG",
      "AVL_WEEK_EXPECTED_PROJECT",
      "AVL_WEEK_EXPECTED_STORE",
      "AVL_WEEK_DASHBOARD",
      "AVL_WEEK_OPERATOR",
    ],
  ],
]);
// Compare against the operator's full URLs when requested, without printing
// them or relying on a list of private identifiers in the repository.
const forbidden = new Set();
if (process.argv.includes("--compare")) {
  for (const key of ["AVL_WALL_CONFIG_FILE", "AVL_WEEK_CONFIG_FILE"]) {
    const path = process.env[key];
    if (!path) throw new Error("Set " + key + " for --compare.");
    try {
      const data = JSON.parse(readFileSync(path, "utf8"));
      const items = key === "AVL_WALL_CONFIG_FILE" ? data.cameras : data.views;
      if (!Array.isArray(items) || !items.length) throw new Error();
      for (const item of items) {
        // Long, installation-specific slugs and exact road identifiers are
        // easy to leave in a fallback branch after replacing a directory.
        if (item.id?.length > 8 && item.id.includes("-")) forbidden.add(item.id);
        if (item.feed?.driveNC?.code) forbidden.add(item.feed.driveNC.code);
        for (const value of Object.values({ ...item, ...item.feed })) {
          if (
            typeof value === "string" &&
            value.startsWith("https://") &&
            new URL(value).pathname !== "/"
          )
            forbidden.add(value);
        }
      }
      for (const id of Object.values(data.river ?? {})) forbidden.add(id);
      if (data.livePage?.path) forbidden.add(data.livePage.path);
      if (data.livePage?.key?.length > 8) forbidden.add(data.livePage.key);
      if (Array.isArray(data.views) && data.name?.length > 8) forbidden.add(data.name);
    } catch {
      throw new Error("Cannot compare the input file for " + key + ".");
    }
  }
}
function inspect(label, file, mode, hash) {
  const warn = (message) => failures.add(label + " " + file + " · " + message);
  if (
    (mode !== "100644" && !(mode === "100755" && file.endsWith(".command"))) ||
    folders.test(file) ||
    (file !== "scripts/family/credentials.ts" &&
      /\b(private|credentials|cookie|session|profile|operator|capture|production)\b/i.test(file)) ||
    (!configs.has(basename(file)) &&
      !textExtensions.has(extname(file)) &&
      file !== ".tool-versions" &&
      file !== ".github/workflows/verify.yml" &&
      file !== "docs/sample-cameras.geojson" &&
      !file.endsWith(".command"))
  )
    warn("review file type or location");
  if (seen.has(file + hash)) return;
  seen.add(file + hash);
  if (Number(git("cat-file", "-s", hash)) > 1024 * 1024) {
    warn("large file");
    return;
  }
  const data = git("cat-file", "blob", hash);
  if (data.includes(0)) {
    warn("binary file");
    return;
  }
  const content = data.toString("utf8");
  if (basename(file) === ".env.example") {
    const vars = content.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("#"));
    if (
      !envKeys.has(file) ||
      vars.join("\n") !==
        envKeys
          .get(file)
          .map((k) => k + "=")
          .join("\n")
    )
      warn("review environment template");
  }
  if (
    file.endsWith(".json") &&
    !file.endsWith("package-lock.json") &&
    /"(cameras|views)"\s*:\s*\[/.test(content)
  )
    warn("review catalog data");
  if (
    file === "docs/sample-cameras.geojson" &&
    !JSON.parse(content).features.every((f) => f.properties.sample === true)
  )
    warn("review exported map");
  for (const [name, re] of signals) if (re.test(content)) warn(name);
  for (const value of forbidden)
    if (content.includes(value)) {
      warn("operator URL or identifier");
      break;
    }
  if (file.endsWith("package-lock.json")) {
    const lock = JSON.parse(content);
    for (const info of Object.values(lock.packages))
      if (info.resolved && (!info.resolved.startsWith("https://registry.npmjs.org/") || !info.integrity))
        warn("non-registry or unverified dependency");
  }
}
function snapshot(rev) {
  const listing = rev ? git("ls-tree", "-rz", rev) : git("ls-files", "--stage", "-z");
  const records = listing.toString().split("\0").filter(Boolean);
  if (!records.length) throw Error("Stage the release files before checking.");
  const label = rev ? rev.slice(0, 8) : "index";
  for (const record of records) {
    const [mode, kind, id] = record.slice(0, record.indexOf("\t")).split(" ");
    const file = record.slice(record.indexOf("\t") + 1);
    const hash = rev ? id : kind;
    inspect(label, file, mode, hash);
  }
}
snapshot();
if (history) {
  const revs = lines("rev-list", "--all");
  if (!revs.length) throw Error("Commit the source before checking its history.");
  for (const rev of revs) {
    snapshot(rev);
    const [author, committer, ...message] = lines("show", "-s", "--format=%ae%n%ce%n%an%n%cn%n%B", rev);
    if (![author, committer].every((e) => /^[^@\s]+@users\.noreply\.github\.com$/i.test(e)))
      failures.add(rev.slice(0, 8) + " · check the commit identities");
    for (const [name, re] of signals)
      if (re.test(message.join("\n")))
        failures.add(rev.slice(0, 8) + " · check commit message for " + name);
  }
  console.log("Reviewed", revs.length, "commits across local refs.");
}
if (failures.size) {
  for (const item of failures) console.error(item);
  process.exitCode = 1;
} else
  console.log(
    "Checked",
    seen.size,
    "source file versions. Review the diff and hosting settings separately.",
  );
