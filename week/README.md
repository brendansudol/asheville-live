# A week in photographs

This optional app answers a small question. What changes over seven days when you look at the same places at the same time? Review samples by day or camera, inspect a single image, and export the results for private analysis.

The [wall](../README.md) and gallery are in one repository. Their directories have independent package installs, hosting settings and permissions. No code imports the wall's camera list into the study.

## Explore locally

Use Node 22.14 or later in the 22 series. From the repository root, run

```sh
npm --prefix week ci
npm --prefix week run demo
```

Open [the sample gallery](http://127.0.0.1:37942). Illustrations are generated in memory. One example camera goes offline and later slots have not happened yet. Try the timeline, arrow keys, image viewer, CSV and ZIP downloads. Stopping the process discards the in-memory archive.

Only `demo` starts this loopback server. It clears inherited study and storage settings, binds to loopback and rejects control and workflow routes. `npm run dev` inside this folder starts plain Next.js. Its archive API stays disconnected without a matching production binding.

## Review a branch

A Vercel **preview** build uses the same [illustrations](demo/render.ts) as the local demo. The prebuild step creates a static example timeline and WebP files in the reserved, ignored directory `public/illustrations/`. The browser can open, compare and export them without calling the study APIs. The example has no workflow ID or real camera URLs. A normal production build clears the generated files and uses the authenticated archive APIs.

Keep Vercel Authentication on all domains. Give previews **no** operator settings, storage integration variables or wall settings. The build stops if it finds any. Limit storage integrations to production. For Git deployments, use `week/` as the root, `npm run build` as the build command and allow access to the shared artwork in `src/` outside the root. Neither preview nor production needs the wall's installed dependencies. Keep access to private deployment settings restricted to trusted code.

To test this locally with Chrome and no credentials, run `npm --prefix week run test:preview` at the repository root. This command replaces the local Next.js build. Run `npm --prefix week run build` again before testing the ordinary disconnected server. Do not save any of your own files in the generated directory.

## Decide what to collect

Obtain permission for each source, the capture frequency, retention period and anyone who can view or export images. A publisher's permission to show a live stream can differ from its permission to keep stills. Avoid capturing private spaces. Keep operator data, photos and downloads outside source control.

An operator supplies one private JSON document via `AVL_WEEK_CONFIG_FILE` (absolute path) or `AVL_WEEK_CONFIG` (raw JSON). Neither is needed for the demo. The [schema](lib/settings.ts) validates the document before use. The following example uses a past date and a fictional image path so you can check the format offline.

```json
{
  "version": 1,
  "name": "example-january",
  "first": 1705320000000,
  "controlOpens": 1705276800000,
  "views": [
    {
      "id": "ridge",
      "name": "Example ridge",
      "area": "Overlook",
      "provider": "Example publisher",
      "url": "https://example.org/ridge",
      "still": "https://preview.resortcams.com/example-only/illustration.jpg",
      "fast": false
    }
  ]
}
```

Save the example outside the repository and check the plan locally. This computes dates and unique storage keys. It never contacts a camera, starts work or opens a store.

```sh
AVL_WEEK_CONFIG_FILE="$HOME/private/asheville/study.json" npm --prefix week run check:plan
```

- Choose a new, stable `name` for each study. It scopes the storage prefix and the workflow's duplicate-start protection. Names and view IDs use lowercase letters, numbers and hyphens. Keep all identifiers unique.
- `first` and `controlOpens` are Unix milliseconds. Start at 7 am in `America/New_York`. Open a short setup window before that time. The [calendar](lib/calendar.ts) computes each day's local clock separately across daylight saving changes.
- Supply 1–9 views. Include the publisher's `url` and an extra `credit` URL if needed. These are visible to authorized viewers. Use only stable HTTPS links without credentials.
- Choose `still` or one of the supported players, `hls` or `embed`. A player may also have a fallback still. Mark a low-resolution preview with `preview: true`. Set `maxAgeMinutes` to adjust the default 13-minute limit for the publisher's Last-Modified header. Missing timestamps cannot establish freshness.
- The supported still hosts, restricted HLS paths and numeric embed format are defined in [settings](lib/settings.ts). Extending a source also requires reviewing [redirects](lib/stills.ts), [player requests](lib/players.ts), attribution and a mock test. Changing a URL alone cannot add a new adapter.

## Schedule and retention

Each day runs from 7 am through 7 pm Eastern, inclusive. Hourly views have 13 opportunities per day. `fast: true` selects all 49 quarter-hour slots. With six hourly views and three fast views the [seven-day workflow](workflows/week.ts) has 343 time slots and up to 1,575 scheduled images, plus one setup image per view. There is no recurring cron or automatic second week.

A slot more than eight minutes late is skipped. The [collector](lib/collect.ts) records gaps and the [image checks](lib/picture.ts) reject small, blank or stale sources and flag exact repeats. A successful image is a WebP up to 1920 × 1440 and 2.5 MB. Brightness and contrast are diagnostic. They do not prove that a camera is showing the right place.

The [store](lib/store.ts) requests a seven-day lifetime for each upload, including the index. Expected expiry is midnight UTC after seven full days following the UTC upload date. Files expire in groups. The index's clock restarts when it is updated. The [image API](app/api/image/route.ts) also checks the camera, schedule and age before reading. **Review early** if you need the first day's images. Downloaded files have their own retention responsibility.

## Deploy only with private access

Use a separate project rooted at `week/`. Keep the wall and gallery credentials separate. **Require Vercel Authentication on every deployment and domain, including production.** The gallery relies on that outer boundary for viewing. Its operator token protects writes only. Check the home page, `/api/status` and `/api/image` as a signed-out visitor before connecting an archive.

Use the blank [settings reference](.env.example). Only the gallery's production environment should receive the study settings and store connection.

| Input | Purpose |
| --- | --- |
| `AVL_WEEK_CONFIG` | Private study JSON. A laptop's file path will not exist on the host. |
| `AVL_WEEK_EXPECTED_PROJECT` | Exact project identifier to compare with `VERCEL_PROJECT_ID`. |
| `AVL_WEEK_EXPECTED_STORE` | Expected private store identifier. Use a dedicated **private** Blob store. |
| `AVL_WEEK_OPERATOR` | Separate high-entropy operator secret, at least 40 characters. Never send it to a browser. |
| `AVL_WEEK_DASHBOARD` | Optional team and project dashboard URL for a link to the run. |

The [binding checks](lib/bindings.ts) require production, a matching project and a matching store connection. The integration supplies `BLOB_STORE_ID` with OIDC or `BLOB_READ_WRITE_TOKEN`. Conflicting identifiers disable access. The controls do not verify the project's deployment-protection settings for you.

## Operate a single approved run

1. Verify the intended production deployment, permissions, unique study name, roster, plan, archive privacy and expiry policy. Keep the deployment ID and later the run ID in private operations notes.
2. Before any write, inspect the authenticated gallery, [status API](app/api/status/route.ts) and workflow dashboard for an existing run. For a new study only, during the setup window use the [operator endpoint](app/api/control/route.ts). Its server-to-server POST requires platform authorization, no Origin header, `x-study-operator` and `x-study-action`.
3. The `check` action **saves real setup photos** and verifies expiration. Inspect credits, quality and identity privately. After every view passes and the study is approved, `start` submits a single workflow. Both actions close at the first slot. Never include operator headers in logs or browser code.
4. Confirm one run, its first wake-up and its first scheduled batches. The gallery shows progress and missing images. The status API excludes image fingerprints, media paths and storage credentials. Keep images and raw status responses private.
5. If a request times out, look up the existing run before trying anything else. A deploy or rollback does not move a running workflow to another revision. Preserve the originating deployment and store through the review period. For an urgent stop, cancel that exact run from its dashboard and verify it stopped. Check the archive separately.

Use the [test guide](../docs/verification.md) for local validation and [cost guide](../docs/costs.md) for sizing. A normal contribution needs no production access.
