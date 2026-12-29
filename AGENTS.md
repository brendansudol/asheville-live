# Working on Asheville Live

## Start here

- Check `git status --short --branch` and recent commits. Preserve unrelated edits. The [code guide](docs/features.md) traces a camera and a photo through the apps.
- For the owner’s installation, follow [the handoff instructions](docs/handoff.md#owner-context) to find their optional private `<repository>-notes` README. Public contributions need only this checkout.
- Use Node 26.x as specified in [.tool-versions](.tool-versions). Follow the [wall](README.md#try-the-wall) or [gallery](README.md#try-the-gallery) quick start. Each has its own lockfile. Next.js may append guidance to this file during development. Review generated changes separately.

## Boundaries to preserve

- Share UI code across examples and configured data. Plain Next.js serves the illustrated wall. The hosted wall’s custom server protects pages, assets, APIs and video connections.
- Use generated media for tests, previews and reviews. Keep credentials, real catalogs, logs and photos outside Git. Keep private storage and production settings out of CI and previews. The wall preview uses its own test password.
- Preserve credits, verify camera identity and distinguish live video, stills and replays. Respect provider retry delays.
- The [study](week/README.md) has its own approved roster. Adding a wall camera must never start collection. Confirm permission before changing capture, retention or sharing. Check the authenticated gallery or `/api/status` for an existing run. Operator actions `check` and `start` write real data. Keep an active study on its original deployment.

## Verification and handoff

Use a branch and [pull request](CONTRIBUTING.md). Run the [relevant checks](docs/verification.md). Viewer and hosted builds share `.next`, so build the one you intend to launch last. Review the staged diff, run `npm run check:release` and verify the author email before pushing.

Both **Camera wall** and **Photo study** must pass. Review the [protected preview](docs/hosting.md#deploy-from-one-repository) when built. Merging to `main` can deploy a connected app. Verify the live revision and [record the handoff](docs/handoff.md#finish-a-change).
