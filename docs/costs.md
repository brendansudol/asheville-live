# Operating costs

The illustrated wall and gallery run on your computer with no hosted infrastructure. A deployed wall uses compute for requests, stills and automatic road video. A deployed study adds scheduled work, private object storage and downloads. Use the hosting dashboard for actual rates, included usage and billing alerts.

## Estimate video transfer

The [encoder](../scripts/family/media.ts) sets a target bitrate for each DriveNC view. For a rough decimal GB estimate, multiply kilobits per second by hours and by 0.00045. Add viewers separately. Network and container overhead, retries, codec behavior and changing scenes affect measured usage.

| What one visitor watches | Target bitrate | Approximate transfer per hour |
| --- | ---: | ---: |
| One 480 × 270 tile at 9 fps | 228 kb/s | 0.10 GB |
| Eight simultaneous tiles | 1,824 kb/s | 0.82 GB |
| One enlarged 896 × 504 view at 15 fps | 860 kb/s | 0.39 GB |

For example, two people each watching eight views for 15 minutes every day for 30 days use about 12.3 GB of outgoing video at the target rate. This excludes thumbnails, page loads, direct provider traffic, startup and reconnects. A screen left on for eight hours every day can use about 197 GB per month at the same eight-view rate.

A [server room](../scripts/family/room.ts) shares an upstream player among visitors on the same instance. Each viewer still receives their own bytes. The room accepts up to eight distinct active road cameras and 16 connections per instance. Extra instances can repeat upstream work. Some other media loads directly in the viewer's browser.

## Size a photo study

The [plan](../week/README.md) has finite hourly and quarter-hour opportunities. Six hourly and three fast views give 1,575 possible scheduled photos and nine setup images. At an average of 200 kB per saved photo, those 1,584 images total about 317 MB before expiration. The 2.5 MB per-image ceiling puts this example under 4 GB of image payload. Actual bytes depend on the scenery and duplicate rate. The archive index, workflow steps, browser launches for player captures, reads and exports add separate usage.

## Keep usage predictable

- Choose a small traffic preset, use **One** or **Auto** in the playback settings, and pause or close idle walls. Review requests, compute and outbound transfer after a typical week.
- Leave the site protected. Inspect each project's usage individually and set an alert before expanding access. A viewer count is a poor proxy for total watch time.
- Prefer stable, authorized stills for the study when they meet the quality target. Use quarter-hour collection where the extra pictures provide a measurable benefit.
- Review and export a study once while the files are available. Downloaded archives can be large, and their deletion is up to the recipient.
