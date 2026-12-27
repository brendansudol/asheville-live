# Handoff

Start with [AGENTS.md](../AGENTS.md) and the [README](../README.md). A fresh checkout can run both apps without production access.

## Where changes belong

| Task | Start here | Check |
| --- | --- | --- |
| Grid, map, sharing or sign-in | [Wall code](features.md#common-changes) in `src/` and `scripts/` | [Illustrated wall](../README.md#try-the-wall) and [wall tests](verification.md#wall) |
| Add a camera with an existing player | The owner’s [catalog](catalog.md), outside Git | Validate the file and confirm the credit and map pin |
| Gallery, capture or exports | [Capture and export code](features.md#follow-a-photo) in `week/` | [Illustrated gallery](../README.md#try-the-gallery) and [gallery tests](verification.md#gallery) |
| Release or rollback | [Hosting guide](hosting.md) and the owner’s records | Active domain, revision and access controls for that project |

Each app has its own install and deployment. Changes to the wall’s sample scenes can also affect gallery illustrations. Test both demos when editing shared artwork.

## Owner context

For authorized work on `owner/project`, the optional owner guide is the README of the private `owner/project-notes` repository. Use the original GitHub name even if the checkout folder was renamed. Confirm the owner and private visibility, then read the file through an authorized GitHub connection. No second checkout is needed.

Use the guide for product decisions. Keep it out of public reviews, commits and builds. Skip this lookup in CI and on forks. If the guide is unavailable, continue with examples and ask only for missing details that affect the task. Access to notes alone gives no authority to deploy or collect images.

## Finish a change

Follow the [contribution checklist](../CONTRIBUTING.md). Leave the next person the branch, revision, checks run and remaining issues. Keep deployment IDs, rollback targets, workflow state and permission records in the owner’s private operations log.
