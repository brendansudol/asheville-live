// Each Node test file runs in a separate process. Never use operator settings.
for (const key of Object.keys(process.env)) {
  if (key.startsWith("AVL_WEEK_") || key.startsWith("BLOB_"))
    delete process.env[key];
}
process.env.VERCEL = "0";
