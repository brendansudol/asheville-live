# Code guide

The wall has one grid, one detail viewer and one map. They render the same catalog whether a developer is exploring the illustrated example or a private operator is watching approved sources.

## Follow a camera

1. A [Node launcher](../scripts/family/server.ts) calls [loadWall](../src/data/config.ts) at startup. The validator accepts one complete versioned input or falls back to the [illustrated catalog](../src/data/samples.ts) when both settings are empty. An invalid catalog stops startup.
2. Once the access requirements are met, the launcher registers a [process-local catalog](../src/data/runtime.ts). The Node launcher and Next.js handlers have separate module caches. They share this value within one process. Plain Next.js has no registration path and always uses examples.
3. [Layout](../src/app/layout.tsx) prepares the catalog for the browser with [browserDirectory](../src/data/catalog.ts). The browser needs names, coordinates, credits, IDs, playback links and a preview route. Full still URLs, board hints and the publisher lookup settings stay server-side. The [catalog context](../src/components/Catalog.tsx) builds indexes and sharing helpers once per input.
4. [Dashboard](../src/components/Dashboard.tsx) combines local preferences with URL filters. [Directory](../src/lib/directory.ts) and [sharing](../src/lib/sharing.ts) own search, bounds, ordering, selection and link parsing. Treat IDs as durable. The same ID selects a location on the [map](../src/components/CameraMap.tsx), the [grid](../src/components/CameraTile.tsx) and the [viewer](../src/components/Viewer.tsx).
5. The [frame route](../src/app/api/frame/route.ts) looks up a camera by ID. [Frames](../src/lib/frames.ts) handles bounded reads, validated redirects, resizing and temporary caching. The [GeoJSON endpoint](../src/app/api/cameras/route.ts) projects map metadata without upstream image links.

## Common changes

| Goal | What to change | What to verify |
| --- | --- | --- |
| Add a view using an existing source type | [Private configuration](catalog.md) | Validate it and check attribution, placement, source freshness and detail playback. |
| Change the illustrations | [Sample rows](../src/data/samples.ts) and [scene renderer](../src/lib/scene.ts) | Regenerate art and the sample GeoJSON. Exercise reduced motion and the separate gallery demo. |
| Add a filter or sharing option | Directory and sharing helpers, [tools](../src/components/Tools.tsx) and [share sheet](../src/components/Share.tsx) | Empty results, refresh, shared links, back navigation, missing IDs and the saved list. |
| Add a playback format | [Camera model](../src/lib/model.ts), schema, browser projection, [media player](../src/components/MediaPlayer.tsx) and tile | Unit tests, a local media fixture, cleanup on scrolling, loss of connection, paused state and detail mode. |
| Support another iframe | [Allowed origins](../src/lib/embed-origins.ts) shared with [Next.js headers](../next.config.ts) | Review the exact trusted origin and permission to embed. Test an allowed and a rejected host. |
| Change the map | CameraMap and [styles](../src/app/globals.css) | Single marker, overlapping sites, clustered overview, mobile panel, keyboard access, tile credit and area selection. |
| Change the family sign-in or lock flow | [Sign-in page](../scripts/family/door.ts), [server access checks](../scripts/family/access.ts) and [session UI](../src/components/FamilySession.tsx) | Open a shared link while signed out. Sign in, verify the selection, then lock. Check other tabs, API requests and new video connections. |
| Change the gallery or capture process | [Follow a photo](#follow-a-photo) and [study guide](../week/README.md) | Test the calendar, image checks, storage and browser. Preserve identifiers already used in the archive. |

## Video and stills

The tile reports visibility to the grid. Visible views receive the playback budget. The grid suspends work for hidden tabs, respects reduced motion and yields priority to an enlarged view. Preview availability and an advancing video are separate states.

- Native video and ordinary HLS go through MediaPlayer. Some camera services supply their own embedded player. The provider controls whether it allows autoplay, needs a gesture or is unavailable.
- [PartnerStream](../src/components/PartnerStream.tsx) keeps credit and labels fallback recordings. For the specialized EarthCam page adapter, `livePage.camera` selects a single partner HLS view whose configured player is a recording. The [resolver](../src/app/api/biltmore/route.ts) checks the publisher's exact key and playlist path. It returns no live URL when validation fails. The two-view [river page](../src/app/river.html/route.ts) uses two configured widget IDs.
- The hosted DriveNC path uses the published map player in [a server browser](../scripts/family/players.ts). It checks camera identity, starts players in batches and backs off under load. [Media](../scripts/family/media.ts) produces silent H.264 fragments. [Room](../scripts/family/room.ts) shares a camera on an instance, limits concurrent views and releases unused sources.
- The [WebSocket protocol](../src/lib/road-wire.ts) carries the selected numeric IDs and focused view. [Connection](../src/lib/road-connection.ts) renews a socket while waiting for replacement frames. [WebPicture](../src/lib/web-picture.ts) appends media and checks playback progress. A slow or unsupported browser can still use previews and links. There is no permanent stream URL in the catalog.
- [Desktop options](desktop.md) use separate local paths. The hosted wall does not depend on them.

## Follow a photo

For a new gallery feature, start with `npm --prefix week run demo` and [generated examples](../week/demo/fixtures.ts). A new way to compare images can often use the existing gallery data without changing collection.

1. The [study settings](../week/lib/settings.ts) supply a separate roster. The [calendar](../week/lib/calendar.ts) decides which views are due at each local time. The [workflow](../week/workflows/week.ts) waits for each slot and stops after the last one.
2. The [collector](../week/lib/collect.ts) requests a still or a player frame. [Image checks](../week/lib/picture.ts) distinguish an exact repeat from an unavailable or stale frame. The [store](../week/lib/store.ts) saves frames that pass the checks and records each outcome. Preserve these distinctions in summaries.
3. Behind platform authentication, the [status endpoint](../week/app/api/status/route.ts) returns the schedule and log. The [image endpoint](../week/app/api/image/route.ts) checks the view, time and expiry. The live operator actions `check` and `start` write data. Use the [local tests](verification.md) for development.
4. The [gallery](../week/app/page.tsx) uses [view helpers](../week/lib/view.ts) for counts, periods and CSV export. Check [the photo viewer](../week/app/Photo.tsx) and [daily ZIP](../week/app/DayZip.tsx) when changing credits or availability. A saved image can expire while its log entry remains.

## Keep both apps easy to change

Put example camera rows in the example catalog and provider cases in [fictional fixtures](../tests/fixtures.ts). Avoid hard-coded installation IDs in UI components or browser checks. Add any new operator fields to the relevant schema and explain what viewers receive. Use the [verification guide](verification.md) to check default and configured behavior from the same source.
