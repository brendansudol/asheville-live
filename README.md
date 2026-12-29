# Asheville Live

Explore Asheville and the Blue Ridge Mountains through a camera grid and map. Open a view, save favorites on your device or share a selection. The optional photo study lets you compare a week of images by place and time.

![Four illustrated example views of a mountain ridge, a city square, a river and a bridge](docs/wall.svg)

Both apps use TypeScript and Next.js. The wall lives at the root and the [photo study](week/README.md) in `week/`. Each has its own install, deployment and access controls.

**Try both with illustrations.** You only need Node 26.x and npm. If you use mise, run `mise install` from the repository root to install the version in [.tool-versions](.tool-versions). Check that `node --version` prints `v26.x.x` before installing dependencies. Camera lists, credentials and saved photos stay outside the repository. Run commands from the repository root.

## Try the wall

```sh
npm ci
npm run dev
```

Open [the wall](http://127.0.0.1:3000) to see 16 locally drawn scenes. Opening the map requests OpenStreetMap tiles.

- Click a tile for a larger view. Use the arrow keys to move between results, **Tour** to advance automatically and **Esc** to close.
- Press **/** to search. Star views to save them locally. **Share** turns the current selection into a link that works on the same installation.
- Try [the traffic preset](http://127.0.0.1:3000/traffic), [the map](http://127.0.0.1:3000/?view=map) or [a single view](http://127.0.0.1:3000/screen?camera=market). Choose **Wall** from the map to keep the visible area.
- Use **Wall layout** to limit playback. Pausing stops wall updates. Reduced motion preferences are respected.

## Try the gallery

Start the gallery in a second terminal.

```sh
npm --prefix week ci
npm --prefix week run demo
```

Open [the gallery](http://127.0.0.1:37942). Explore a day, step through a location or export CSV and ZIP files. The demo simulates an outage and keeps images in memory. It never starts collection or connects to storage.

## Bring your own cameras

Save the [example catalog](docs/catalog.md) as `$HOME/private/asheville/wall.json` outside the repository. Replace the placeholder URLs with media you have permission to display.

`npm run dev` always shows illustrations. Stop it before starting the helper on the same port. This example validates your catalog and disables the local traffic relay.

```sh
(
  export AVL_WALL_CONFIG_FILE="$HOME/private/asheville/wall.json"
  npm run check:config && ASHEVILLE_VIDEO=0 npm run dev:helper
)
```

Open [the configured wall](http://127.0.0.1:3000) to load your providers. Viewers can inspect playback addresses. Keep credentials and signed URLs out of the catalog. [Storing photos](week/README.md#decide-what-to-collect) requires separate permission.

## Run the hosted version locally

Stop the development server. For an illustrated production build, run these commands in a shell without camera or access settings.

```sh
npm run build
npm start
```

The [local server](http://127.0.0.1:37800) runs illustrations without a password. The [hosting guide](docs/hosting.md) explains the access record required for a configured production server or hosted deployment.

DriveNC autoplay runs Chromium on the server. Visitors need only a compatible browser. [Other players](docs/features.md#video-and-stills) depend on provider availability and playback rules.

## Develop and extend

| Goal | Start here |
| --- | --- |
| Pick up work with a new collaborator or agent | [Handoff](docs/handoff.md) and [AGENTS.md](AGENTS.md) |
| Add a source, filter, playback adapter or map feature | [Code guide](docs/features.md) and [catalog format](docs/catalog.md) |
| Work on capture, retention, gallery or export | [Capture and export code](docs/features.md#follow-a-photo) and [study guide](week/README.md) |
| Verify either app without contacting providers | [Test guide](docs/verification.md) |
| Review hosting, access and operating costs | [Hosting](docs/hosting.md), [privacy](SECURITY.md) and [costs](docs/costs.md) |
| Use a foreground desktop viewer | [Optional desktop tools](docs/desktop.md) |
| Submit a change | [Contributing](CONTRIBUTING.md) |

Original code, documentation and generated artwork are available under the [MIT license](LICENSE). Third-party camera imagery and player services remain subject to their own permissions and attribution requirements. See [Notices](NOTICES.md).
