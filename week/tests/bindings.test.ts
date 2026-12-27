import "./isolated";
import test from "node:test";
import assert from "node:assert/strict";
import {
  illustratedPreview,
  privateStoreOrigin,
  runDetailsUrl,
} from "../lib/bindings";
import { GET as readStatus } from "../app/api/status/route";

const expected = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  VERCEL_PROJECT_ID: "prj_fixture",
  AVL_WEEK_EXPECTED_PROJECT: "prj_fixture",
  AVL_WEEK_EXPECTED_STORE: "store_CameraDemo",
};
const withStore = { ...expected, BLOB_STORE_ID: "store_CameraDemo" };
const origin = "https://camerademo.private.blob.vercel-storage.com";

test("only an unbound preview can build the sample archive", () => {
  assert.equal(illustratedPreview({}), false);
  assert.equal(illustratedPreview(withStore), false);
  const preview = { VERCEL_ENV: "preview" };
  assert.equal(illustratedPreview(preview), true);
  assert.equal(privateStoreOrigin(preview), undefined);
  for (const name of [
    "AVL_WEEK_CONFIG",
    "AVL_WEEK_OPERATOR",
    "BLOB_STORE_ID",
    "BLOB_READ_WRITE_TOKEN",
    "AVL_WALL_CONFIG",
    "AVL_FAMILY_ACCESS",
  ]) {
    assert.throws(
      () => illustratedPreview({ ...preview, [name]: "test" }),
      /Remove all operator and storage settings/,
    );
  }
});

test("only the bound production project may access the configured private store", () => {
  assert.equal(privateStoreOrigin(withStore), origin);
  assert.equal(
    privateStoreOrigin({
      ...expected,
      BLOB_READ_WRITE_TOKEN: ["test", "blob", "rw", "CameraDemo", "test"].join(
        "_",
      ),
    }),
    origin,
  );
  assert.equal(privateStoreOrigin({}), undefined);
  assert.equal(privateStoreOrigin(expected), undefined);
  for (const change of [
    { VERCEL: undefined },
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "development" },
    { VERCEL_PROJECT_ID: "prj_clone" },
    { AVL_WEEK_EXPECTED_PROJECT: undefined },
    { AVL_WEEK_EXPECTED_STORE: undefined },
    { AVL_WEEK_EXPECTED_STORE: "store_demo.example" },
    { BLOB_STORE_ID: "store_other" },
    { BLOB_READ_WRITE_TOKEN: "invalid" },
    {
      BLOB_READ_WRITE_TOKEN: ["test", "blob", "rw", "OtherStore", "test"].join(
        "_",
      ),
    },
  ])
    assert.equal(privateStoreOrigin({ ...withStore, ...change }), undefined);
});

test("dashboard links stay on the expected origin and require a valid run", () => {
  const base = "https://vercel.com/example-org/example-app";
  const id = "wrun_fixture";
  const env = { AVL_WEEK_DASHBOARD: base + "/" };
  assert.equal(
    runDetailsUrl(env, id),
    base + "/workflows/runs/" + id + "?environment=production",
  );
  for (const value of [
    undefined,
    "",
    base + "?token=bad",
    base + "/extra",
    "https://vercel.com.invalid/a/b",
    "https://example.invalid/",
    "http://vercel.com/team/app",
  ])
    assert.equal(runDetailsUrl({ AVL_WEEK_DASHBOARD: value }, id), undefined);
  for (const value of [undefined, "invalid", "wrun_../x", "wrun_123?redirect"])
    assert.equal(runDetailsUrl(env, value), undefined);
});

test("an unconfigured checkout cannot read status or return a run link", async () => {
  const r = await readStatus();
  assert.equal(r.status, 503);
  assert.match(r.headers.get("cache-control") ?? "", /private, no-store/);
  assert.deepEqual(Object.keys(await r.json()), ["error"]);
});
