// Server deployment constraints. Configuration selects a destination, never
// a credential. Vercel Authentication must cover all domains for this project.
type Env = Readonly<Record<string, string | undefined>>;

// This controls a build of the fictional gallery. The real APIs still require
// a production binding, including when a preview URL is opened directly.
export function illustratedPreview(env: Env): boolean {
  if (env.VERCEL_ENV !== "preview") return false;
  if (
    Object.entries(env).some(
      ([key, value]) =>
        value && /^(AVL_WEEK_|BLOB_|AVL_WALL_|AVL_FAMILY_)/.test(key),
    )
  )
    throw Error("Remove all operator and storage settings from previews.");
  return true;
}

export function privateStoreOrigin(env: Env): string | undefined {
  const project = env.AVL_WEEK_EXPECTED_PROJECT;
  const store = env.AVL_WEEK_EXPECTED_STORE;
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    !project ||
    !/^prj_[A-Za-z0-9_-]+$/.test(project) ||
    env.VERCEL_PROJECT_ID !== project ||
    !store ||
    !/^store_[A-Za-z0-9]+$/.test(store)
  )
    return;
  const id = store.slice("store_".length);
  const connected = env.BLOB_STORE_ID;
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!connected && !token) return;
  // A linked store can use OIDC or a read/write token. The pinned SDK
  // derives the latter's store ID from the fourth underscore-delimited field.
  // If both are present, neither may point at a different store.
  if (connected && connected !== store && connected !== id) return;
  if (token && token.split("_", 4)[3] !== id) return;
  return `https://${id.toLowerCase()}.private.blob.vercel-storage.com`;
}

export function runDetailsUrl(env: Env, id?: string) {
  const project = env.AVL_WEEK_DASHBOARD;
  if (
    !project ||
    !/^https:\/\/vercel\.com\/[a-z0-9-]+\/[a-z0-9-]+\/?$/.test(project) ||
    !id ||
    !/^wrun_[a-zA-Z0-9_-]+$/.test(id)
  )
    return;
  return `${project.replace(/\/$/, "")}/workflows/runs/${id}?environment=production`;
}
