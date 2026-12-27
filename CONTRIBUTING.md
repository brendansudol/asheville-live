# Contributing

Start with the [illustrated wall and gallery](README.md). They run locally without live camera credentials. The [code guide](docs/features.md) points to the components, data model, playback paths and tests.

1. Make a focused change on a branch. Keep the two applications in this repository and use the shared interface for example and configured data.
2. Add a regression test. For a provider change, use fictional identifiers and simulated responses. Cover unavailable media as well as successful playback. Preserve credit and distinguish a replay from live video.
3. Run the relevant [checks](docs/verification.md). The pull request runs the camera wall and photo study checks. A maintainer must approve checks from outside forks. For a UI change, check keyboard controls, narrow screens and reduced motion. Include a screenshot using the illustrated example when helpful.
4. Update the guides for changed commands, configuration or behavior. Describe the change, tests and known limitations in your pull request.

Private camera catalogs, live addresses, raw logs, screenshots of real feeds and photo archives do not belong in contributions. Please read [Security](SECURITY.md) before reporting sensitive issues. Include only material you have the right to contribute under the [MIT license](LICENSE). See [Notices](NOTICES.md) for third-party rights.
