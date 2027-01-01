# Releasing

Releases are cut from `main` by pushing a version tag. Nothing else publishes anything.

## Steps

1. Merge the work into `main` through a pull request (CI must be green: type check, lint, unit tests,
   dependency audit, build and end-to-end tests).
2. Run `npm run check:sources`. It reads every source that needs no key from the real servers, through the
   app's own proxy, and compares the result with `scripts/source-counts.json`. Fix or remove a red source.
   When the new numbers are right, run it again with `-- --save` and commit the file. Sources with a key are
   not checked. It runs only when you start it: there is no timer and no CI job.
3. Move the `[Unreleased]` entries in `CHANGELOG.md` under a new `## [x.y.z] - yyyy-mm-dd` heading.
4. Bump the version: `npm version x.y.z --no-git-tag-version`, commit as `bump: release version x.y.z`, push.
5. Tag that commit and push the tag: `git tag -a vx.y.z -m "vx.y.z" && git push origin vx.y.z`.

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

## After the release, by hand

**winget.** The package ID is `Jeremy8776.AIModelDB`. Once the first version is accepted, each release needs one public pull request to
`microsoft/winget-pkgs`. Use the link with the version in it. The `latest` link changes its content, so its hash would stop matching.

```
wingetcreate update Jeremy8776.AIModelDB --version x.y.z --urls https://github.com/Jeremy8776/AIModelDB/releases/download/vx.y.z/AI-Model-DB-Setup.exe
```

Check the files it writes, then run it again with `--submit`. Do not add `/currentuser` to the installer switches: a silent install is already for
the current user, and an update must keep an install for all users as it is.

**MCP bridge.** `mcp-bridge/` is a small program for MCP clients that cannot use a local address, and for the MCP registry, which lists
packages only. It changes rarely, so it has its own version and its own tag. When it changes:

1. Set the same version in `mcp-bridge/server/index.js`, `manifest.json` and `server.json`. A test compares them.
2. Pack it from PowerShell: `tar -a -cf ai-model-db-mcp.zip -C mcp-bridge manifest.json icon.png server`, then rename it to `.mcpb`.
3. `gh release create mcp-bridge-vx.y.z ai-model-db-mcp.mcpb --latest=false`. Without `--latest=false` the download links and the app's update
   check would point at the bridge.
4. Put the SHA-256 of that file in `mcp-bridge/server.json`, then `mcp-publisher login github` and `mcp-publisher publish`.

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

- No Apple Developer ID: the macOS build is ad-hoc signed and not notarized. Users open it with System Settings >
  Privacy & Security > Open Anyway, or with `xattr -cr` when macOS says "damaged". Right-click and Open no longer works
  from macOS 15 on. The README and the release text in `release.yml` give the same steps. Only Apple Silicon is built.
- The Windows installer is not code signed, so SmartScreen warns. `verifyUpdateCodeSignature` is
  `false`; updates are checked with the app's own Ed25519 update key instead (see `SECURITY.md`).
- Releases are immutable and `v*` tags are protected by a ruleset. A published release cannot be
  edited, so "delete and tag again" above needs a new version number.
- Actions are pinned to commit SHAs; Dependabot (`.github/dependabot.yml`) proposes updates weekly.
