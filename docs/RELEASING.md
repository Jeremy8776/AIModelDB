# Releasing

Releases are cut from `main` by pushing a version tag. Nothing else publishes anything.

## Steps

1. Merge the work into `main` through a pull request (CI must be green: type check, lint, unit tests,
   dependency audit, build and end-to-end tests).
2. Move the `[Unreleased]` entries in `CHANGELOG.md` under a new `## [x.y.z] - yyyy-mm-dd` heading.
3. Bump the version: `npm version x.y.z --no-git-tag-version`, commit as `bump: release version x.y.z`, push.
4. Tag that commit and push the tag: `git tag -a vx.y.z -m "vx.y.z" && git push origin vx.y.z`.

## What the tag does (`.github/workflows/release.yml`)

- A `check` job runs first: type check, lint and unit tests. Nothing is built, signed or published
  if one of them fails.
- Builds Windows (`windows-2022`), Linux (`ubuntu-24.04`) and macOS (`macos-15`) in parallel.
  Runners are pinned so a `-latest` image migration cannot change a release.
- Each build uploads its installers as a workflow artifact. `electron-builder` runs with
  `--publish never`, so it never creates a release on its own.
- A single `publish` job runs only if **all three** built, checks that every expected file exists
  (`.exe`, `.dmg`, `.AppImage`, `latest.yml`, `latest-linux.yml`) and creates the GitHub release.
  A failed platform therefore never leaves a half-published release that auto-update could pick up.
- A `sign` job then signs each installer with the update key (`UPDATE_SIGNING_KEY`), writes
  `<installer>.sig`, and creates a build provenance attestation. It fails if the key is missing
  or does not match the public key in `electron/update-verify.js`. See `SECURITY.md`.
- The Linux download is an AppImage. No `.deb` or `.rpm` is built.
- No code signing certificate is used on any platform.

## Testing a change to the pipeline

A pull request that touches `release.yml` runs the checks and the three builds and keeps the output as workflow
artifacts (7 days) without publishing, but the `sign` job does not run on pull requests.
To exercise update signing as well, run the workflow by hand on `main` (`gh workflow run release.yml --ref main`):
it builds exactly like a tag build and publishes nothing. Do that before tagging a release when the
pipeline or the signing setup changed.

## If a release goes wrong

- Delete the release and its tag (`gh release delete vx.y.z --cleanup-tag --yes`), fix, and tag again.
  Because publishing is one atomic job, a failed check or build leaves nothing to clean up.
- Users who already auto-updated stay on that version; ship a new patch version rather than reusing a tag
  that was published.

## Known limits

- No Apple Developer ID: the macOS build is ad-hoc signed and not notarized (right-click, Open).
  Only Apple Silicon is built.
- The Windows installer is not code signed, so SmartScreen warns. `verifyUpdateCodeSignature` is
  `false`; updates are checked with the app's own Ed25519 update key instead (see `SECURITY.md`).
- Releases are immutable and `v*` tags are protected by a ruleset. A published release cannot be
  edited, so "delete and tag again" above needs a new version number.
- Actions are pinned to commit SHAs; Dependabot (`.github/dependabot.yml`) proposes updates weekly.
