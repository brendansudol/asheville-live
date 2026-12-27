# Working on Asheville Live

This checkout is the source for the camera wall and the optional photo study. Use the same components for the illustrations and operator-configured data. Keep private configuration and deployment records outside Git.

## Start here

1. Inspect `git status --short --branch` and recent commits. Keep unrelated changes intact. Read [the handoff](docs/handoff.md) and [the code guide](docs/features.md).
2. Use Node 22.14+ within the 22 series. Run `npm ci` at the root for the wall and `npm --prefix week ci` for the gallery. The two apps own their dependency graphs and lockfiles.
3. Use `npm run dev` for the illustrated wall and `npm --prefix week run demo` for the illustrated gallery. These need no operator credentials, paid resources, Chrome profile or live cameras.
4. For authorized deployment work, confirm the project, directory and access settings separately for each app. Read [hosting](docs/hosting.md) and the owner's private release notes when available. A local checkout cannot tell you which version is running.

## Boundaries to preserve

- The wall takes a runtime catalog. The standalone Next.js entry always serves examples. The custom HTTP server guards pages, assets, APIs and WebSocket upgrades. Keep real configuration, signed links, cookies, identifiers for active deployments, logs and personal data outside source, client bundles and test output.
- The gallery preview uses generated images only. Keep operator and storage settings out of previews. The gallery uses a separate, explicitly approved list of views, a finite schedule and a private store. A change to the wall must never add a camera to collection. Verify approval before changing capture scope, dates, retention or who can see exports. Use generated images in tests and reviews.
- Operator requests can start a real study. Check for an existing run before recovery. A new deployment does not transfer ownership of a running workflow. See the [gallery guide](week/README.md).
- Retain provider credits. Confirm camera identity before showing live status, honor retry delays and distinguish recordings from live views. Never commit an operator catalog or real image as a fixture.

## Verification and handoff

Use [the test matrix](docs/verification.md) for the affected apps. Viewer and hosted builds share `.next`. Finish with the build you intend to launch. Run `npm run check:release` after staging to check the index and review the diff manually. This check does not clear old Git history for publication.

Update the relevant guides when a command, schema or boundary changes. Record checks run and any deferred work. Keep deployment URLs, release revisions for active installations, project IDs and run IDs in an owner-only note outside Git.
