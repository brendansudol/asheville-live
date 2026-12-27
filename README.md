# Asheville Live

A camera wall and map for Asheville and the Blue Ridge Mountains, built with TypeScript and Next.js. Browse a grid, open a view, save favorites on your device, or share a selection. The optional gallery lets you review a week of photographs by place and time.

![Four illustrated example views of a mountain ridge, a city square, a river and a bridge](docs/wall.svg)

**One repository contains both apps.** The wall lives at the root. [The photo study](week/README.md) lives in `week/`. Each has its own installation, deployment and access controls. A fresh checkout runs on illustrations. Live camera lists, credentials and saved photos stay outside the repository.

## Try the wall

Use Node 22.14 or newer in the 22 series and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [the local wall](http://127.0.0.1:3000). The 16 example scenes are drawn locally. The map requests OpenStreetMap tiles when opened. No camera account, browser extension or hosting account is needed.

- Click a tile for a larger view. Use the arrow keys to move between results, **Tour** to advance automatically and **Esc** to close.
- Press **/** to search. Star views to save them locally. **Share** turns the current selection into a link that works on the same installation.
- Try [the traffic preset](http://127.0.0.1:3000/traffic), [the map](http://127.0.0.1:3000/?view=map) or [a single view](http://127.0.0.1:3000/screen?camera=market). Choose **Wall** from the map to keep the visible area.
- Use **Wall layout** to limit playback. Pausing stops wall updates. Reduced motion preferences are respected.

## Try the gallery

In a second terminal at the repository root, run

```sh
npm --prefix week ci
npm --prefix week run demo
```

Open [the local gallery](http://127.0.0.1:37942). It creates example images in memory, including a simulated outage. Explore a day, step through a location, or export a CSV or ZIP. No workflow starts and no storage is connected. [Protected gallery previews](week/README.md#review-a-branch) use the same illustrations.

## Bring your own cameras

Save the [example camera file](docs/catalog.md) outside the repository and replace its placeholder URLs with media you can display. `npm run dev` always shows illustrations. Stop it before starting the helper on the same port.

This checks your file, then serves your wall on [127.0.0.1:3000](http://127.0.0.1:3000) with the local traffic relay off. Opening the wall contacts your providers. The file setting lasts only for this session.

```sh
(
  export AVL_WALL_CONFIG_FILE="$HOME/private/asheville/wall.json"
  npm run check:config && ASHEVILLE_VIDEO=0 npm run dev:helper
)
```

Use only sources you have permission to display. Authorized viewers receive the information needed to open the players and see credits. Keep passwords, temporary grants and signed media URLs out of camera data. A configured wall never grants permission to take or store photos.

## Run the hosted version locally

Stop the development server. For an illustrated production build, run these commands in a shell without camera or access settings.

```sh
npm run build
npm start
```

The custom server listens on [127.0.0.1:37800](http://127.0.0.1:37800). Local illustrations work without a password. A configured wall or hosted instance requires a server-only access record. [The hosting guide](docs/hosting.md) covers configuration, the container and how to test before release.

DriveNC autoplay uses a server-side Chromium process and a same-origin video connection. A visitor needs only a compatible browser. Direct players, HLS, MP4, still images and the illustrated examples have separate playback paths. Availability, delays and provider rules still apply.

## Develop and extend

| Goal | Start here |
| --- | --- |
| Pick up work with a new collaborator or agent | [Handoff](docs/handoff.md) and [AGENTS.md](AGENTS.md) |
| Add a source, filter, playback adapter or map feature | [Code guide](docs/features.md) and [catalog format](docs/catalog.md) |
| Work on capture, retention, gallery or export | [Study guide](week/README.md) |
| Verify either app without contacting providers | [Test guide](docs/verification.md) |
| Review hosting, access and operating costs | [Hosting](docs/hosting.md), [privacy](SECURITY.md) and [costs](docs/costs.md) |
| Use a foreground desktop viewer | [Optional desktop tools](docs/desktop.md) |
| Submit a change | [Contributing](CONTRIBUTING.md) |

Original code, documentation and generated artwork are available under the [MIT license](LICENSE). Third-party camera imagery and player services remain subject to their own permissions and attribution requirements. See [Notices](NOTICES.md).
