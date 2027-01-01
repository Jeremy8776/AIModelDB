# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 0.11.x  | :white_check_mark: |
| < 0.11  | :x:                |

## Reporting a Vulnerability

We take security seriously. If you discover a security vulnerability in AI Model DB, please follow these steps:

### How to Report

1. **Do NOT** create a public GitHub issue for security vulnerabilities
2. Use GitHub's [private vulnerability reporting](https://github.com/Jeremy8776/AIModelDB/security/advisories/new)

### What to Include

- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

### Response Timeline

- **Acknowledgment**: Within 48 hours
- **Initial Assessment**: Within 7 days
- **Resolution Target**: Within 30 days for critical issues

## Security Considerations

### Local Data Storage

AI Model DB stores all data locally on your machine:

- **API keys and custom header values**: In localStorage. The desktop app encrypts them with the operating system's key store. See "API Key Handling" for the two cases where they are not encrypted.
- **Models, MCP servers, skills and history snapshots**: Stored in IndexedDB
- **Settings**: Stored in localStorage
- **Agent Access settings and the approved AI addresses**: Files in the app's data folder
- **A log**: `app.log` and `app.old.log`, about 1 MB each. Keys and tokens are removed before a line is written, and your home folder becomes `~`. The app never sends the log. Read it before you share it

**The app sends data only to:**
- The data sources you enabled (Hugging Face, OpenRouter, the MCP registry and others)
- The AI providers you set up, when you start a validation or switch on an AI feature for syncs (see "AI Features")
- Google Translate, for model texts from a sync that are in Chinese, Japanese or Korean, if you switch it on (Settings > Data Sources). It is off for new users. Settings from before version 0.12 keep it on, because it had no switch
- GitHub, to check for app updates: after the start, and once a day while the app is open
- An agent you connect yourself, if you turn on Agent Access. It is off by default and listens on this computer only

### AI Features

- **No AI provider is on by default.** AI validation runs only when you start it.
- **AI discovery and the AI safety check are off by default.** Each has its own switch in Settings > API Config. The safety check also asks before each run and shows how many models and requests it would send.
- These features send model metadata to the provider you chose, and the provider may charge for it.

### Custom AI Addresses

The desktop app sends AI requests only to the built-in providers, to Ollama on its standard port on this computer, and to addresses you approved.

- To use another address, for example your own gateway or Ollama on another computer, save it in Settings > API Config. The app then shows a system prompt that names the exact address. Deny is the default answer.
- An approval covers one exact address: scheme, host and port. Nothing else on that host is included.
- Settings > API Config lists the approved addresses. Remove one to block it again.
- Allow only an address you set up or trust. It receives your API key for that provider, your custom headers and the model data that is checked. An address that starts with `http://` is not encrypted, and the prompt says so.
- Custom headers of a provider are sent only to an address you approved, and they do not follow a redirect to another address. The built-in providers and Ollama on this computer get only the standard headers the app itself uses, such as `Authorization` and `User-Agent`.
- The app never sends custom headers that control the connection or say who is asking, such as Host, Cookie, Origin, and names that start with `Proxy-` or `Sec-`. It also leaves out values with line breaks.
- Values of custom headers are removed from server error messages before the app shows or logs them. They are saved in the same way as API keys (see "API Key Handling"). Values that an older version saved as plain text are encrypted the next time the app saves its settings.

### API Key Handling

- In the desktop app, API keys and custom header values are encrypted with the operating system's key store (Electron `safeStorage`) before they are saved
- **They are saved as plain text in two cases:** in the web version (a browser has no key store), and in the desktop app when the system has no key store (for example Linux without a keyring). Settings > Security shows a warning when this applies
- Keys are only used for direct API calls to their respective services
- Keys are never logged or transmitted elsewhere

### Third-Party Services

When you enable data sources, the application connects to:
- Model sources, such as Hugging Face (huggingface.co), OpenRouter (openrouter.ai), models.dev, Civitai (civitai.com, off until you switch it on), OpenModelDB (openmodeldb.info), Ollama Library (ollama.com) and Artificial Analysis (artificialanalysis.ai, needs a key)
- MCP sources, such as the official MCP registry (registry.modelcontextprotocol.io), npm, PyPI, crates.io, Docker and Glama (needs a key)
- GitHub (api.github.com and raw.githubusercontent.com), for repositories, skills and rules

Settings > Data Sources lists every source and has a switch for each one.

When you use an AI feature, the application connects to the provider you chose, for example:
- OpenAI API (api.openai.com)
- Anthropic API (api.anthropic.com)
- Google AI API (generativelanguage.googleapis.com)
- DeepSeek API (api.deepseek.com)
- Perplexity (api.perplexity.ai), OpenRouter (openrouter.ai) and Cohere (api.cohere.com)
- Ollama on this computer (127.0.0.1:11434)
- An address you approved (see "Custom AI Addresses")

### Electron Security

- Context isolation is enabled
- Node integration is disabled in renderer
- Preload scripts use contextBridge
- Content Security Policy (CSP) is configured
- Only the app's own page can use the bridge to the main process. Browser permissions are refused, except writing to the clipboard for the Copy buttons
- One copy of the app runs at a time, so two windows cannot write to the same database

## Update and Download Verification

The installers are not signed with a commercial code signing certificate. Two other checks are in place.

### 1. Build provenance (for people downloading by hand)

Each installer on a release has a GitHub artifact attestation. It is a signed, public record that the file was built by the release workflow in this repository. To check a download, install the [GitHub CLI](https://cli.github.com/) and run:

```
gh attestation verify AI-Model-DB-Setup.exe --repo Jeremy8776/AIModelDB
```

Use the name of the file you downloaded. If the file was changed after the build, or was built somewhere else, the command fails.

### 2. Signed updates (inside the app)

The auto-updater used to trust only `latest.yml` and the SHA-512 in it. Both sit on the GitHub release, so anyone able to edit a release could replace both.

Now the release workflow also signs each installer with an Ed25519 key and uploads `<installer>.sig` beside it. The app holds the public half of that key. After an update downloads, the app:

1. fetches the `.sig` file from the GitHub release (GitHub hosts only),
2. checks the signature over the version, the file name and the file's SHA-512,
3. only then offers "install", and only then allows install on quit.

If the signature file cannot be downloaded, nothing is installed and you can try again. If a file fails its signature, the app deletes it and warns you not to install that version by hand. Because the version is part of what is signed, an old installer cannot be offered again under a newer version number.

A build with no public key set refuses every update. It never falls back to "allow".

### Limits

- **This does not remove the Windows SmartScreen warning**, or the macOS Gatekeeper prompt. Those need a certificate from a recognised authority. [SignPath Foundation](https://signpath.org/) offers free code signing to open source projects that meet its conditions. This project has not applied and may or may not qualify. See the [code signing policy](docs/CODE-SIGNING.md).
- The private update key is stored as a GitHub Actions secret. The check protects against an edited release and a tampered download. It does not protect against a full takeover of the GitHub account or of the release workflow, because that would give access to the key.
- macOS has no auto-update (the release has a `.dmg` only). The app tells you about a new version and opens the download page. Check the download with `gh attestation verify`.

### One-time setup (maintainer)

1. Generate the key pair. The private key file must be outside the repository:
   `node scripts/update-keygen.js C:\path\outside\repo\aimodeldb-update.pem`
2. Add the contents of that file as the repository secret `UPDATE_SIGNING_KEY` (Settings > Secrets and variables > Actions). From a terminal, `gh secret set UPDATE_SIGNING_KEY --repo Jeremy8776/AIModelDB` reads the value from standard input, so pipe the file in. Then keep the file offline.
3. Paste the public key the script printed into `UPDATE_PUBLIC_KEY` in `electron/update-verify.js` and commit it.
4. In the repository settings, turn on **immutable releases**, so release assets and tags cannot be changed after publishing.
5. Add a **tag ruleset** for `v*` (Settings > Rules > Rulesets): restrict creation, update and deletion to the maintainer.
6. Optional: run the Release workflow by hand (Actions > Release > Run workflow) as a dry run. It signs but publishes nothing.

The release workflow fails, and publishes nothing, if the secret is missing, if the app still has the placeholder key, or if the two are not a pair. To replace a key, ship a release that carries the new public key but is signed with the old one, then switch the secret.

## Best Practices

1. **Keep Updated**: Always use the latest version for security fixes
2. **API Key Safety**: Never share your API keys or configuration files
3. **Download Source**: Only download from official GitHub releases
4. **Verify Downloads**: Run `gh attestation verify` on the installer (see above)

## Dependencies

We regularly update dependencies to patch known vulnerabilities. Run `npm audit` to check for issues in a development environment.
