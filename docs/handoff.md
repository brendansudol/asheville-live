# Handoff

Start at the [README](../README.md). For a change to the interface or player, run the illustrated wall first. For a change to the photo timeline or export, run the illustrated gallery. The [code guide](features.md) traces each view from its source to the screen.

## Where changes belong

| Part | Source of truth | How it runs |
| --- | --- | --- |
| Wall interface and media | `src/` and `scripts/` in this repository | Illustrated Next.js, optional local tools, or the password-protected container |
| Photo gallery and collection | `week/` in the same repository | Local sample server, illustrated preview or a separately protected gallery and finite workflow |
| Real settings and media permissions | Operator's private files and project settings | Validated by the two server schemas. No production data is needed for development. |
| Active release and workflow | Hosting dashboard and private operator notes | Check each project separately. Git history alone cannot identify a live deployment. |

The gallery remains a separate project so its storage, deployment access and collection schedule stay independent. An interface change on the wall can be released without touching a study. Both apps have their own lockfile. The study’s local demo and preview build reuse drawing code from the wall.

## Owner context

When helping the owner with their installation, check for a private brief they have authorized you to read. For a project hosted at `owner/project`, the optional convention is the README of `owner/project-notes`. Use the original repository name, even if the local folder has a different name. Confirm the owner and private visibility. An authorized GitHub connection can read that one file without cloning a second repository.

Use the brief for product goals, permissions and pointers to deployment records. Keep its contents out of public discussions, builds and commits. Check the hosting dashboard for current state. Access to notes alone gives no authority to deploy or collect images.

Skip this lookup in CI, on forks and in public reviews. If the brief is unavailable, continue with the examples. Ask the owner only for details that affect the task.

## Before making a change

- Check the current branch, working tree and local guidance in [AGENTS.md](../AGENTS.md). Preserve work you did not start.
- Identify which app and which mode should change. Reproduce the issue with generated inputs. Use the [private configuration format](catalog.md) only for approved local operator work.
- A full camera catalog, operating URLs, storage records, image exports and credentials belong outside the checkout. Keep the exact permission scope with those records.
- A change to the camera list never implies permission to add it to a study. Read the [study guide](../week/README.md) before touching capture or retention.

## Finish a change

Work on a branch and run the appropriate [checks](verification.md). The [deployment guide](hosting.md#deploy-from-one-repository) covers protected previews and which paths trigger each build. Document new fields and defaults and include a failure test. For a visual change, review wide and narrow screens, reduced motion and keyboard controls. Use only the generated examples in issues, reviews and screenshots.

When an owner requests deployment, confirm the project root, protection and version from the [hosting guide](hosting.md). Use a protected test deployment first. Keep any running study on its originating deployment. Record the deployed revision and rollback target in private notes.

Leave the next person the branch and revision, what changed, the commands that passed, observed limitations, and any work deliberately left alone. Keep publication separate from merging a change. Before making any repository public, inspect its full history, references, review artifacts and author identities as well as the current files.
