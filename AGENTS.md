# Working on Asheville Live

This checkout is the source for the camera wall and the optional photo study. Use the same components for the illustrations and operator-configured data. Keep private configuration and deployment records outside Git.

## Start here

When working on the owner’s installation, follow [the handoff instructions](docs/handoff.md#owner-context) to find their optional private `<repository>-notes` README. It records goals for the wall and photo study. Public contributions need only this checkout.

1. Inspect `git status --short --branch` and recent commits. Keep unrelated changes intact. Read [the handoff](docs/handoff.md) and [the code guide](docs/features.md).
2. Use Node 22.14+ within the 22 series. Run `npm ci` at the root for the wall and `npm --prefix week ci` for the gallery. The two apps own their dependency graphs and lockfiles.
3. Use `npm run dev` for the illustrated wall and `npm --prefix week run demo` for the illustrated gallery. Neither needs credentials, a Chrome profile or live cameras. Next.js can append managed instructions to this file during development. Review those changes separately.
4. For authorized deployment work, confirm the project, directory and access settings separately for each app. Read [hosting](docs/hosting.md) and the owner's private release notes when available. A local checkout cannot tell you which version is running.

## Boundaries to preserve

- The wall takes a runtime catalog. The standalone Next.js entry always serves examples. The custom HTTP server guards pages, assets, APIs and WebSocket upgrades. Keep real configuration, signed links, cookies, identifiers for active deployments, logs and personal data outside source, client bundles and test output.
- Use generated examples in tests, previews and reviews. The hosted wall preview needs its own test password. Keep production credentials, private catalogs and storage bindings out of CI and previews.
- The gallery uses a separate, explicitly approved list of views, a finite schedule and a private store. A change to the wall must never add a camera to collection. Verify approval before changing capture scope, dates, retention or who can see exports.
- The operator actions `check` and `start` write real data. Check the authenticated gallery or `/api/status` for an existing run before recovery. A new deployment does not transfer ownership of a running workflow. See the [gallery guide](week/README.md).
- Retain provider credits. Confirm camera identity before showing live status, honor retry delays and distinguish recordings from live views. Never commit an operator catalog or real image as a fixture.

## Verification and handoff

Use a branch and a pull request for contributions. Both **Camera wall** and **Photo study** must pass. Check the [protected preview](docs/hosting.md#deploy-from-one-repository) when a build runs. Merging to `main` can deploy a connected app. Verify the active revision after a release.

Use [the test matrix](docs/verification.md) for the affected apps. Viewer and hosted builds share `.next`. Finish with the build you intend to launch. Run `npm run check:release` after staging to check the index and review the diff manually. Check the public commit author and email before pushing. The release check does not clear old Git history.

Update the relevant guides when a command, schema or boundary changes. Record checks run and any deferred work. Keep deployment URLs, release revisions for active installations, project IDs and run IDs in an owner-only note outside Git.
