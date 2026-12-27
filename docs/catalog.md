# Configuring the wall

The Node launcher loads one complete camera catalog at startup. With no input it uses [illustrations](../src/data/samples.ts). To add or reorder cameras, edit your private catalog and restart the launcher.

## A minimal catalog

Save this JSON as `$HOME/private/asheville/wall.json` outside the checkout. The placeholder URLs are valid for testing the format. Replace them with authorized media before viewing.

```json
{
  "version": 1,
  "frameOrigins": ["https://pictures.example.org"],
  "cameras": [
    {
      "id": "town-square",
      "name": "Town Square",
      "area": "Downtown",
      "category": "City",
      "coords": [35.6, -82.55],
      "precision": "area",
      "provider": "Example Town",
      "source": "https://town.example.org/camera",
      "description": "An example view across the square.",
      "feed": {
        "kind": "player",
        "format": "hls",
        "player": "https://video.example.org/live/index.m3u8",
        "frame": "https://pictures.example.org/latest.jpg",
        "refresh": 120,
        "wall": true
      }
    }
  ]
}
```

From the repository root, validate it without contacting any providers.

```sh
AVL_WALL_CONFIG_FILE="$HOME/private/asheville/wall.json" npm run check:config
```

This setting applies only to validation. Follow the [local preview instructions](../README.md#bring-your-own-cameras) to load the file. For other tools, set `AVL_WALL_CONFIG_FILE` on the command that starts the tool.

## Choose an input

| Setting | Purpose |
| --- | --- |
| `AVL_WALL_CONFIG_FILE` | Absolute path to a server-readable JSON file. Use this during local development. |
| `AVL_WALL_CONFIG` | Raw JSON or a compact value produced by `scripts/wall-config.ts --pack`. Use this for the container. |

Use one input. If both are empty, the default is the illustrated catalog. Invalid settings stop launch. The maximum decoded input size is 512 KiB. Compression is only a transport format. Store it privately and never set a `NEXT_PUBLIC_` variable for either input.

## Camera fields

[The schema](../src/data/config.ts) rejects unknown keys. Supply 1–200 cameras with unique IDs. IDs start with a lowercase letter or digit and contain up to 64 lowercase letters, digits or hyphens. They identify favorites, selections, URLs, player sessions and exported features. Keep them stable.

- `coords` uses latitude then longitude. The GeoJSON endpoint reverses the order. Choose `site`, `approximate` or `area` for `precision` and use coarse coordinates where appropriate.
- `category` is `City`, `Traffic`, `Mountains` or `Water`. Optional `tags` is a searchable string.
- `source` is the provider's human-readable HTTPS page. `provider` names the owner. Put additional credit links in `feed.credit` where a partner requires them.
- `refresh` is the interval in seconds between preview checks, from 15 to 86,400. Use a conservative value that respects the publisher's update schedule.
- Use HTTPS addresses intended for embedding or display. Leave out passwords, internal hosts, expiring playback links and access tokens. Direct playback URLs and credits are visible to authorized viewers.

| Feed | Behavior |
| --- | --- |
| `{"kind":"snapshot","frame":"https://pictures.example.org/latest.jpg","refresh":120}` | Server reads a fixed image URL. Optional `fullFrame` supplies the larger photo. |
| `{"kind":"player","format":"video","player":"https://video.example.org/show.mp4","wall":true,"refresh":120}` | Native muted video. A preview is optional. Use `"format":"hls"` for HLS with browser fallback. |
| `{"kind":"player","player":"https://www.youtube-nocookie.com/embed/EXAMPLE","wall":false,"refresh":120}` | Provider iframe. `wall:false` waits for the enlarged viewer. Only approved [frame origins](../src/lib/embed-origins.ts) are accepted. |
| `{"kind":"external"}` | A credited link for a provider that does not offer inline playback. |

List every preview and full image origin in `frameOrigins` as an HTTPS origin without a trailing slash. A request to `/api/frame` takes an ID and optional size, never a destination URL. The app fetches stills by ID, checks type and size and converts them to WebP. Browser HLS needs compatible cross-origin response headers from the media provider. Adding a domain to `frameOrigins` cannot change browser playback permissions.

## Optional features

- `traffic` is an ordered list of traffic IDs for `/traffic`. Omit it to choose up to eight traffic views automatically. An empty list disables the preset. `weather:true` enables the Asheville airport weather display.
- The DriveNC adapter needs a published camera with a matching `nc-<number>` ID, coordinates, `Traffic` category and a snapshot feed with `driveNC: {id, code}`. The validator requires the matching DriveNC still URL. Optional `boards` entries of the form `[county, page, [numericIds]]` speed up the legacy loopback list viewer. They cannot add cameras.
- `partner:true` enables persistent attribution and partner HLS status. `replay` identifies a provider-published HLS recording. The UI labels it **Replay**. The specialized river adapter takes `river: {primary, alternate}` with two approved HDRelay widget UUIDs. Use `/river.html?autoplay=1` for the primary view and append `#alternate` for the other one. The EarthCam page lookup takes `livePage: {camera, key, path}` for one partner HLS camera with a recording as its base player. Its fallback stays labeled **Replay**. Check [the implementation map](features.md) before enabling them for a new provider.

The [study](../week/README.md) has its own roster, permissions, credentials and retention policy.

## Export

The wall serves GeoJSON at `/api/cameras`. To export the same data without opening a player, choose a new output path outside the checkout. The export refuses to overwrite files. `--check` compares the result with the same catalog.

```sh
(
  set -e
  export AVL_WALL_CONFIG_FILE="$HOME/private/asheville/wall.json"
  output="$HOME/private/asheville/map.geojson"
  npm run export:catalog -- --output "$output"
  npm run export:catalog -- --check --output "$output"
)
```

With both wall settings unset, `npm run export:catalog` and `npm run preview:art` regenerate the checked-in [sample GeoJSON](sample-cameras.geojson) and illustrations.
