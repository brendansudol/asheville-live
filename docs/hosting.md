# Hosting and access

The gallery is optional. Use a separate Vercel project for each app so its credentials, storage and releases stay independent.

| Target | Root | Runtime | Viewer access |
| --- | --- | --- | --- |
| [Wall](../vercel.json) | Repository root | [Container](../Dockerfile) with a [custom Node server](../scripts/family/server.ts) | App password, plus platform authentication for previews |
| [Gallery](../week/vercel.json) | [`week/`](../week/README.md) | Next.js, Workflow and private Blob | Platform authentication on every domain, including production |

## Deploy from one repository

Before linking Git, confirm the team, project root, domains and environment scopes. Linking can start a build. Leave any active study on its original deployment through collection and review. Gallery previews need [access to shared artwork](../week/README.md#review-a-branch) outside `week/`.

| Environment | Wall | Gallery |
| --- | --- | --- |
| Production | Private `AVL_FAMILY_ACCESS` and approved `AVL_WALL_CONFIG` | Separate private study settings, operator access and private storage |
| Preview | Platform authentication, a separate test `AVL_FAMILY_ACCESS` and **no camera configuration** | Platform authentication and [generated illustrations](../week/README.md#review-a-branch), with no study settings, operator credentials or storage binding |
| CI | Generated examples and simulated sources | Generated frames and a local test calendar |

Check inherited variables and storage integrations. Keep Git Fork Protection enabled and review outside contributions before approving builds or workflows. To keep deployment addresses private, disable Vercel’s Git comments, commit statuses and GitHub deployment records. Inspect builds in the Vercel dashboard.

Before merging, wait for [both checks](verification.md#automated-checks) and test the protected preview in a fresh browser. Expect 16 illustrated views after wall login or nine gallery views with a **Demo** label. After merging to `main`, [verify the release](#validate-a-release) and keep a rollback target.

### Check a skipped build

The [build filters](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand) compare `HEAD` with the branch’s [previous successful deployment](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_git_previous_sha). A new branch or missing comparison commit triggers a build. Redeploy explicitly for settings-only changes.

- The wall watches container and build files, `src/`, `public/`, `scripts/family/` and `scripts/traffic/`.
- The gallery watches `week/` except its README and tests. Previews also watch shared sample data and artwork.

A documentation-only push can appear as **Canceled**. Check that the ignore command exited with code 0 and that the domain still points to the expected ready deployment. The latest build attempt can differ from the live revision.

If an unrelated change rebuilds, look for a missing comparison commit or `git diff --no-index` in the build log. Check the root and both `.vercelignore` files. Leave Git metadata available on Vercel. [Vercel CLI omits local Git metadata](https://vercel.com/docs/builds/build-features#ignored-files-and-folders) and the wall has its own [Docker allowlist](../.dockerignore). Update [the filter tests](../tests/deployments.test.ts) when build inputs change.

## Choose a wall process

| Local launch | Input and access |
| --- | --- |
| `npm run dev` | Illustrated examples on `127.0.0.1:3000`. Plain Next.js never installs an operator catalog. |
| [Configured helper](../README.md#bring-your-own-cameras) | Loads a private catalog on loopback with the local traffic relay off. |
| `npm run build` then `npm start` | Compiles and runs the same HTTP server used by the container. Its local port defaults to 37800. It requires a gate for any configured catalog. |
| `npm run build:viewer` then `npm run window` | Optional [foreground viewer](desktop.md). Rebuild with `npm run build` before using the family server again. |

The container binds its HTTP port on all interfaces. The app refuses a hosted start without a valid access record. For a strictly local Docker illustration test only, the Docker command below maps the container port to loopback. It uses the illustrated catalog without a password.

```sh
docker build -t asheville-wall .
docker run --rm -p 127.0.0.1:37800:80 -e AVL_LOCAL_DEMO=1 asheville-wall
```

## Configure the wall privately

The [configuration guide](catalog.md) covers the catalog. Pass settings to the runtime process through your secret manager or environment. The custom server reads settings at startup. Do not bake them into an image, put them in `next.config.ts` or publish them with a `NEXT_PUBLIC_` prefix. The blank [environment template](../.env.example) names the inputs.

- **`AVL_FAMILY_ACCESS`** holds a salted scrypt verifier and a separate session signing key. Generate one record per installation and give the same record to every instance. The password is 12–128 characters after trimming. Use a unique, strong passphrase.
- **`AVL_WALL_CONFIG`** contains a private catalog, optionally compacted. Use `AVL_WALL_CONFIG_FILE` instead on a machine that has an accessible private file. The absolute path from a developer laptop will not be present in the container.
- **`ASHEVILLE_ORIGIN`** is optional. Set it to the exact canonical origin, with scheme and no trailing slash, when the proxy needs an explicit public origin. This pins login and socket origin checks to that domain. Leave it unset for ordinary same-origin requests on multiple protected domains.
- **`AVL_FUNCTION_SECONDS`** optionally describes the runtime duration budget in seconds. The server rotates sockets before that limit. This setting does not change the host's own limit.

### Local shell example

This example uses zsh with the dependencies installed, after you have created a private catalog. It keeps the passphrase out of shell history. For a real deployment, send the two outputs directly to the target's protected runtime settings. Keep them out of build logs and terminal transcripts.

```sh
(
  set -e
  set -o pipefail
  catalog="$HOME/private/asheville/wall.json"
  AVL_WALL_CONFIG_FILE="$catalog" npm run check:config
  npm run build
  read -rs 'wall_pass?Wall passphrase '
  printf '\n'
  AVL_FAMILY_ACCESS=$(printf '%s' "$wall_pass" | node --import tsx scripts/access-key.ts)
  unset wall_pass
  export AVL_FAMILY_ACCESS
  AVL_WALL_CONFIG_FILE="$catalog" npm start
)
```

To validate the compact transport without printing the value, run

```sh
(
  set -e
  catalog="$HOME/private/asheville/wall.json"
  AVL_WALL_CONFIG=$(AVL_WALL_CONFIG_FILE="$catalog" node --import tsx scripts/wall-config.ts --pack)
  export AVL_WALL_CONFIG
  npm run check:config
)
```

`scripts/access-key.ts` and `scripts/wall-config.ts --pack` write only their machine-readable result to stdout. Use a private pipe for that output. The compact format is gzip plus Base64, which is reversible.

## Validate a release

1. Run the [offline checks](verification.md). Record the exact revision and access settings in a private handoff. Back up the private inputs separately from Git.
2. Confirm the project root, region, container support, available memory, runtime limits and WebSocket support in the target account. Keep old deployments protected. Use synthetic media and isolated settings for previews.
3. On a protected test deployment, use a fresh browser. Check that the wall returns the sign-in screen and `/api/cameras` returns 401 before login. Check the same for previews and aliases. Verify search, maps, source credits and an agreed camera selection after login. Check **Lock** and unauthorized reads again.
4. Review cost and permitted playback scope before inviting anyone. A shared password gives access to the entire configured wall. Send the stable URL and the password separately. To revoke all sessions, generate a new record, replace it in the runtime settings, restart or redeploy, and check older URLs too.
5. Roll back a failed wall release to a known working version with matching settings. Leave the gallery alone. A gallery deployment does not migrate a running workflow.

The signed cookie is scoped to its host, HttpOnly and Secure. Use HTTPS outside loopback. The login form offers a persistent cookie or a session cookie. Login throttling and video sharing are per server instance. See [Security](../SECURITY.md) for the limits of the shared gate.
