# Verification

Use Node 22.14+ in the 22 series. Run commands from the repository root. Use a clean checkout without operator settings, `BASE_URL` or a development server already running. Install the wall with `npm ci` and the gallery with `npm --prefix week ci`.

## Automated checks

The [Verify workflow](../.github/workflows/verify.yml) checks pull requests and updates to `main`. The two read-only jobs, **Camera wall** and **Photo study**, install their own lockfiles. They run on GitHub-hosted runners with Chrome and use the illustrated directory, fictional providers and generated frames. No private settings, real study actions, Vercel tokens or production media are required. A maintainer can rerun the checks from the Actions tab. Use the optional local FFmpeg and Docker tests below when changing those paths.

## Wall

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run check:config
npm run export:catalog -- --check
npm run preview:art -- --check
```

The unit tests cover the catalog, source validation, map and selection data, frame handling, the access gate and player scheduling. The export checks compare the checked-in sample files with their generators.

### Browser tests

Use Playwright's Chromium (`npm run setup:video`) or give `CHROMIUM_PATH` the absolute path of a compatible browser executable for the two Playwright suites. Run the following in order. The first two suites use ports 3107 and 3117 and start their own servers.

```sh
npm run build:viewer
npm run test:browser
npm run test:demo
```

- `test:browser` uses [a fictional full directory](../tests/fixtures.ts) and simulated providers. It exercises the grid, detail, map, filters, saved cameras, sharing, traffic controls and failure handling.
- `test:demo` checks the illustrated example, including narrow screens and reduced motion. It passes a catalog to plain Next.js to verify that this launch path still serves only illustrations.
- `npm run test:media` checks real browser playback using local generated video. It needs installed Google Chrome and FFmpeg with H.264 encoding, available on PATH or through `FFMPEG_PATH`. No camera or media download is needed.

### Hosted entry

```sh
npm run build
npm run test:host
npm run check:renewal
```

The hosted build replaces the viewer build. The [server check](../tests/host.ts) uses a temporary password and local port to confirm startup failures, access boundaries for HTTP and WebSockets, caching, the sample directory and configured GeoJSON. The [renewal test](../scripts/check-renewal.ts) uses locally generated H.264 video to exercise a socket change during playback. Use `TEST_BROWSER=chrome npm run check:renewal` for installed Google Chrome.

An operator can additionally run `npm run test:host -- --configured` with `AVL_WALL_CONFIG_FILE` set. It checks the supplied directory in a disposable local server. It does not fetch upstream images or open real players. Store any private exports and test reports outside the checkout.

To check the actual runtime image with Docker running, use

```sh
docker build -t asheville-wall:local .
npm run test:container
```

Building downloads packages. The test itself uses the already built image, no network and no published ports. It signs in, loads the fictional directory, checks eight visible road subscriptions after a simulated reconnect and encodes a real H.264 frame with the container's Chromium. Use `WALL_TEST_IMAGE` for a different local tag.

## Gallery

```sh
npm --prefix week run format:check
npm --prefix week run check
npm --prefix week test
npm --prefix week run check:plan
npm --prefix week run test:preview
npm --prefix week run build
npm --prefix week run test:browser
```

`test:preview` builds a [static sample archive](../week/README.md#review-a-branch) with no operator settings. Chrome verifies that navigation and downloads require no API or external requests. The production build then removes generated assets. Both suites check that the archive and operator endpoints stay disconnected.

The tests cover date boundaries, expected keys, validation, storage bindings, image quality and retention. The browser check uses a local production build on port 37943. It first verifies disconnected APIs, then supplies generated image responses for timeline, mobile, keyboard, credit and download checks. It uses installed Google Chrome by default. With matching Playwright browsers installed you can also pass `-- chromium webkit firefox`.

For an operator-only schedule check, set `AVL_WEEK_CONFIG_FILE` and run `npm --prefix week run check:plan`. Inspect the counts and dates. The live operator action named `check` is a separate, **writing** action. Never use it as a smoke test.

## Review before sharing code

1. Review the diff and stage the intended files. Run `git diff --cached --check` and `npm run check:release`. This scans the index, including unchanged tracked files, and checks templates, common secrets, deployment identifiers, embedded media and unexpected file types.
2. A maintainer with both external input files can set `AVL_WALL_CONFIG_FILE` and `AVL_WEEK_CONFIG_FILE` and run `npm run check:release -- --compare`. It also checks for operator URLs and identifiers without printing their values.
3. `npm run check:release -- --history` checks locally reachable commits and identities. These heuristics cannot clear a repository for publication. Review all references, old commits, remote artifacts, screenshots and access settings separately. A clean working tree can have private history.
4. Install and build both targets from a clean copy of only the intended files. Check the [README](../README.md) examples and review the [security boundaries](../SECURITY.md). Keep the deployment and publication decisions separate.

## Live checks are opt-in

The local suites above establish application behavior with controlled media. They cannot establish the current availability of an external camera. `check:feeds`, `check:roads`, `check:video`, `check:window` and `check:family` can contact real providers or a deployment. Use these only for an authorized operator test. Keep output private. `check:family` expects a configured traffic preset of one to eight DriveNC cameras and can read a wall passphrase from standard input using `--password-stdin` followed by the site's clean origin.
