# Code signing policy

**State today:** the installers have no commercial code signing certificate, so Windows and macOS warn about them. You can still
[check that a download is genuine](../SECURITY.md#update-and-download-verification).

- **What may be signed:** only installers and programs of AI Model DB, built by the
  [release workflow](../.github/workflows/release.yml) of this repository from a version tag on `main`. Nothing built on a private computer.
- **Who decides:** [Jeremy8776](https://github.com/Jeremy8776) is the committer, the reviewer of changes from others, and the approver of each
  release. Each release needs a manual approval.
- **Changes from others** come in as pull requests. They are reviewed, and the checks must pass, before they are merged.
- **Accounts** that can change the code or sign a release use multi-factor authentication.
- **Privacy:** see the [privacy page](PRIVACY.md). The app sends nothing to the project.
- **Uninstall:** Windows has an uninstaller in Settings > Apps. On macOS and Linux, delete the app file.

Found a signed file that should not be? [Report it in private](../SECURITY.md#reporting-a-vulnerability).
