# Security and privacy

## Report a problem

Report a suspected vulnerability privately to the repository owner. Use GitHub's private vulnerability reporting option if it is enabled. Describe the affected component, the revision and how to reproduce the behavior with the examples. Avoid including private deployments, access links, credentials, real camera images or identifying details. Keep sensitive reports out of public issues and pull requests.

## What viewers can see

A signed-in wall visitor can inspect camera metadata, geographic information, attribution links, playback addresses and downloaded media in their browser. Embedded players and map tile providers receive requests directly from that browser. The [catalog](docs/catalog.md) accepts operator-supplied settings. Only a trusted operator should choose sources, allowed origins and permissions. Enter stable addresses without secrets. The password gate controls access to this installation. It cannot prevent a viewer from copying what they see.

## Access boundaries

- The [hosted wall](docs/hosting.md) checks the password gate before routing pages, app assets and APIs. Road video upgrades require a valid session when protected and a matching origin. The cookie is signed and host-scoped. **Lock** clears it on the current device. Generate a new access record and retire old deployments to revoke shared access across devices. Per-instance throttling does not provide account-level limits or individual revocation.
- Plain Next.js displays only illustrated wall data. The optional local launcher can serve configured views on the loopback interface without a password. Use it only on a trusted machine. Keep it off public tunnels and shared proxies.
- The [study](week/README.md) relies on deployment authentication for every viewer and a separate server-side operator token for writes. Use an independent production project and private storage. Verify all preview, custom, production and historic URLs. A wall login does not grant access to the archive.
- Gallery storage has an expiry policy. Downloads and local copies do not inherit that policy. Limit who receives them and arrange deletion according to the agreed permission scope.

## Keep sensitive data out of changes

Use separate runtime settings for each application. Keep real JSON files, compact catalogs, environment values, password records, store identifiers, deployment links, cookies, HAR files, screenshots and logs outside Git. A compressed catalog is reversible. Use generated fixtures in reviews. Avoid passing secrets through command arguments or terminal output. Keep production credentials out of untrusted preview builds.

For a suspected leak, restrict access to affected deployments, revoke exposed grants and credentials, review current and historical artifacts and check for unauthorized activity. Removing a value from the current revision does not remove it from older copies. Use the [release checks](docs/verification.md) as an additional review step.
