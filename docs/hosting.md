# Hosting and access

The repository describes two deployment targets. A wall-only installation needs just the first. Use separate project settings so the wall never receives storage or photo study credentials.

| Target | Root | Entry | Viewer access |
| --- | --- | --- | --- |
| Wall | repository root | [Dockerfile](../Dockerfile) and [custom Node server](../scripts/family/server.ts) | App password, with additional platform protection for previews as appropriate |
| Optional gallery | [week/](../week/README.md) | Next.js, Workflow and private Blob | Platform authentication on every domain, including production |

The root [Vercel configuration](../vercel.json) selects the container. The [gallery configuration](../week/vercel.json) selects Next.js. The repository does not set account permissions, domain aliases or storage bindings. Check the actual project and team before uploading anything. Avoid exposing production settings to untrusted changes or builds from forks.

## Deploy from one repository

Keep the two projects independent even if both follow `main`. Link each existing project in its Git settings and use the roots in the table above. Keep the gallery on its original deployment until any active study and review period are finished. A Git connection can start a build. Confirm the project, environment scopes and access policy first.

| Environment | Wall | Gallery |
| --- | --- | --- |
| Production | Private `AVL_FAMILY_ACCESS` and approved `AVL_WALL_CONFIG` | Separate private study settings, operator access and private storage |
| Preview | Platform authentication, a separate test `AVL_FAMILY_ACCESS` and **no camera configuration** | Platform authentication and [generated illustrations](../week/README.md#review-a-branch), with no study settings, operator credentials or storage binding |
| CI | Generated examples and simulated sources | Generated frames and a local test calendar |

Never reuse a production password verifier on previews. A separate gate also keeps session keys independent. Review any environment variables inherited through team settings or storage integrations. Keep Git Fork Protection enabled and review outside contributions before allowing either builds or workflows. If deployment addresses should stay out of public discussions, turn off Vercel's Git comments, commit statuses and GitHub deployment records. Review builds in the private dashboard.

For each change, use a branch and pull request. Wait for **Camera wall** and **Photo study** in [Verify](verification.md) and check the protected preview in a fresh browser. The wall preview should show 16 illustrated views after login. A gallery preview should show nine example views and a **Demo** label. The [gallery demo](../week/README.md) also works locally without storage. Merge the tested change into `main`. Confirm the active production revision in the relevant project and keep the prior deployment available for rollback.

Both `vercel.json` files include a [build filter](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand). Each compares `HEAD` with [the previous successful deployment](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_git_previous_sha) on that branch. The wall watches its container configuration, source, public assets and server and traffic scripts. The gallery watches its own directory, excluding tests and its README. Gallery previews also watch the shared artwork in the wall. A documentation-only change can therefore appear as a skipped or canceled build. The first deployment on a branch, or an unavailable comparison commit, triggers a build. Update the filter and [its test](../tests/deployments.test.ts) when changing what the Dockerfile or gallery consumes. Use a deliberate redeploy for settings-only changes.

### Check a skipped build

The [wall](../vercel.json) and [gallery](../week/vercel.json) use Git from the Vercel checkout. Keep `.git` out of the exclusion lists in both `.vercelignore` files. [Vercel CLI already omits local Git metadata](https://vercel.com/docs/builds/build-features#ignored-files-and-folders). The [Docker allowlist](../.dockerignore) controls the wall image independently.

1. Push an app change to a branch and wait for the protected preview to become ready.
2. Push a change to documentation alone on that branch. The build should stop at the ignore step and the previous preview should still work.
3. If the second push builds, check the log for a missing comparison commit or `git diff --no-index`. The latter means Git cannot see the checkout. Check the project root and exclusions. Run the [deployment tests](../tests/deployments.test.ts) after adjusting either filter.

## Choose a wall process

| Command | Input and access |
| --- | --- |
| `npm run dev` | Illustrated examples on `127.0.0.1:3000`. Plain Next.js never installs an operator catalog. |
| `ASHEVILLE_VIDEO=0 npm run dev:helper` | Loopback preview using a configured directory and no local traffic relay. |
| `npm run build` then `npm start` | Compiles and runs the same HTTP server used by the container. Its local port defaults to 37800. It requires a gate for any configured directory. |
| `npm run build:viewer` then `npm run window` | Optional [foreground viewer](desktop.md). Rebuild with `npm run build` before using the family server again. |

The container binds its HTTP port on all interfaces. The app refuses a hosted start without a valid access record. For a strictly local Docker illustration test only, the Docker command below maps the container port to loopback. It does not supply a directory, camera account or password.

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
