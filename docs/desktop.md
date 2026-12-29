# Optional desktop tools

For ordinary viewing, open the hosted wall in a browser. The [hosted server](hosting.md) handles road playback. The following tools are for local development or testing a foreground browser mode. They require no Chrome extension or access to an existing profile.

## Local viewer

Install dependencies at the repository root and use a current Google Chrome. This opens the illustrated example. To load your [own catalog](catalog.md), set `AVL_WALL_CONFIG_FILE` on the `npm run window` command.

```sh
npm run build:viewer
npm run window
```

Open the traffic selection with `npm run window -- --view traffic`. On macOS the matching `Start Asheville Live.command` and `Start Traffic Wall.command` launchers can install dependencies and build the viewer as needed. To inherit environment settings, launch from the terminal where you set them.

[The launcher](../scripts/traffic/window.ts) starts a temporary browser profile and binds the local wall to `127.0.0.1:37660`. Use `npm run dev:viewer` for development on port 3000. Close the window to stop the session. Local preferences and recent start times can remain in the ignored `.local/` directory. Keep this folder private.

## Other ways to test

- Use the [configured wall example](../README.md#bring-your-own-cameras) to test a private catalog in your browser on port 3000 with the local traffic relay off.
- `npm run setup:video` installs Playwright's headless Chromium. With an approved configured wall, `npm run start:helper` after a viewer build runs the local relay on port 37619. Keep local tools on loopback.
- `npm run window -- --site https://wall.example.org` opens a compatible hosted deployment in the foreground viewer. Supply your own final HTTPS origin. Leave out paths, credentials, share codes and query strings. Use a matching local configuration for the optional player controls. Sign in at the wall.
- `npm run package:viewer` creates a hosted viewer under `dist/Asheville Live/`. It includes the JavaScript launcher, notices and Playwright Core. Install Node 26.x and Chrome separately. Package from a clean checkout and distribute only after checking the contents. Never distribute a used viewer folder, which can include local preferences or a saved origin.

The viewer and hosted builds share `.next/`. Run `npm run build` again before `npm start` or the hosted [integration checks](verification.md). A preview or gallery deployment does not need a desktop viewer.
