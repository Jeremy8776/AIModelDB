<p align="center">
  <img src="public/icons/png/512x512.png" alt="AI Model DB" width="128" height="128">
</p>

<h1 align="center">AI Model DB</h1>

<p align="center">
  <strong>The registry and directory for AI models, providers, capabilities, and ecosystem metadata</strong>
</p>

<p align="center">
  <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB-Setup.exe">
    <img src="https://img.shields.io/badge/Windows-Download-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows">
  </a>
  <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB.dmg">
    <img src="https://img.shields.io/badge/macOS-Download-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS">
  </a>
  <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB.AppImage">
    <img src="https://img.shields.io/badge/Linux-Download-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Download for Linux">
  </a>
</p>

<p align="center">
  <a href="https://github.com/Jeremy8776/AIModelDB/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-3b82f6?style=for-the-badge" alt="License">
  </a>
</p>

---

## What's New in 0.11.0

- **24 new sources.** Kaggle, Azure AI Foundry, Replicate, AWS Bedrock, PulseMCP, the Docker MCP Catalog, Hugging Face Skills and more. There are no "coming soon" entries any more. Replicate and AWS Bedrock need your own key.
- **Leaderboard scores.** LMArena, Open LLM Leaderboard, LiveBench and MTEB add their scores to models you already have.
- **You decide when AI is used.** AI discovery and the AI safety check each have their own switch, and both are off until you turn them on. AI validation fills blanks only and never replaces your values.
- **Your own AI servers.** Use a custom provider, or Ollama on another port or computer, after you approve its address.
- **Export and import everything.** One file can hold models, MCP servers and skills, and an import restores them.
- **More control over a sync.** Cancel it at any time, see which sources failed and why, and delete MCP servers and skills with undo.
- **Fixed:** deleted models no longer come back with the next sync, and one model from several sources now stays in one row.

Full details are in the [changelog](CHANGELOG.md).

---

## Part of the DataCert AI Ecosystem

AI Model DB is the registry layer in a three-repo local AI stack:

| System | Role |
|--------|------|
| **AI Model DB** | Registry and directory for models, providers, capabilities, MCP servers, skills, and install metadata |
| **Context Engine** | Context control plane for memory, rules, skills, modes, generated manifests, and cross-tool deployment |
| **DRAM** | Runtime orchestration layer for API daemons, local models, hosted model calls, routing, logs, queues, and process health |

> AI Model DB knows what exists. Context Engine decides what context is active. DRAM runs and routes the systems that execute it.

See [docs/ECOSYSTEM.md](docs/ECOSYSTEM.md) for the system boundaries.

---

## Features

<table>
  <tr>
    <td width="50%">
      <h3>Multi-Source Database</h3>
      <p>Models, MCP servers and skills from more than 60 sources, such as Hugging Face and OpenRouter, in one database.</p>
    </td>
    <td width="50%">
      <h3>LLM-Powered Validation</h3>
      <p>Use AI (OpenAI, Anthropic, Google, DeepSeek, or your own Ollama) to fill blank fields. It never replaces a value you already have, and it runs only when you start it.</p>
    </td>
  </tr>
  <tr>
    <td>
      <h3>Auto-Updates</h3>
      <p>The app tells you about a new version. On Windows and Linux it downloads and installs it, after a check of its signature. On macOS it opens the download page.</p>
    </td>
    <td>
      <h3>Advanced Filtering</h3>
      <p>Filter by domain (LLM, ImageGen, Audio, etc.), license type, commercial usage, tags, and more.</p>
    </td>
  </tr>
  <tr>
    <td>
      <h3>Beautiful UI</h3>
      <p>Sleek dark mode by default with customizable themes. Built for power users who care about aesthetics.</p>
    </td>
    <td>
      <h3>Secure Storage</h3>
      <p>The desktop app encrypts API keys with your system's key store and warns you if there is none. A key is sent only to the service it belongs to.</p>
    </td>
  </tr>
  <tr>
    <td>
      <h3>Edits Survive Sync</h3>
      <p>Manual edits in the model editor are tracked and preserved when you re-sync. Fresh data fills in unchanged fields; your curated values stay yours.</p>
    </td>
    <td>
      <h3>Automatic CJK → English</h3>
      <p>Models from Chinese, Japanese, and Korean sources are auto-translated to English at sync time via Google Translate. No API key required.</p>
    </td>
  </tr>
  <tr>
    <td>
      <h3>Agent Access (MCP)</h3>
      <p>A local MCP server lets Claude Code, Cursor, Codex and other agents search the database, fill missing fields and validate records, with an evidence link for every change.</p>
    </td>
    <td>
      <h3>Review Agent Changes</h3>
      <p>Apply agent edits directly or queue them for review. See before and after values, then approve or reject in the app or in the agent's chat.</p>
    </td>
  </tr>
</table>

---

## Screenshots

<table width="100%">
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/main-view.png" alt="Main View" width="100%">
      <br>
      <em>Main database view</em>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/Details-panel.png" alt="Model Details" width="100%">
      <br>
      <em>Detailed model panel</em>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/Validate-Models.png" alt="Model Validation" width="100%">
      <br>
      <em>AI model validation</em>
    </td>
    <td align="center">
      <img src="docs/screenshots/sync.png" alt="Sync Progress" width="100%">
      <br>
      <em>Multi-source sync</em>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/Details-image-prev.png" alt="Image Preview" width="100%">
      <br>
      <em>Image Model Preview</em>
    </td>
    <td align="center">
      <img src="docs/screenshots/Add-manual.png" alt="Add Model" width="100%">
      <br>
      <em>Manual model entry</em>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/Import.png" alt="Import Models" width="100%">
      <br>
      <em>Bulk import tools</em>
    </td>
    <td align="center">
      <img src="docs/screenshots/settings.png" alt="Settings" width="100%">
      <br>
      <em>Global settings & APIs</em>
    </td>
  </tr>
</table>

---

## Quick Start

### First Launch

1. **Download** the installer for your platform from the [Releases](https://github.com/Jeremy8776/AIModelDB/releases/latest) page
2. **Install** and launch AI Model DB
3. **Complete** the onboarding wizard to select data sources
4. **Configure** API keys (optional, for AI validation and for sources that need one)
5. **Sync** to populate your database

### Data Sources

More than 60 sources can be turned on in Settings. They cover three kinds of entry:
- **Models** - Hugging Face, Civitai, OpenModelDB, Ollama, OpenRouter, Artificial Analysis (benchmarks and pricing), Kaggle, Replicate, PyTorch Hub, leaderboards (LMArena, Open LLM Leaderboard, LiveBench, MTEB), Azure AI Foundry, AWS Bedrock, and provider catalogues such as OpenAI, Anthropic, Google Gemini, Cohere and NVIDIA NIM
- **MCP servers** - the official MCP registry, npm, PyPI, crates.io, Smithery, Glama, PulseMCP, Docker, Apify and curated lists
- **Skills and rules** - skill directories and curated prompt, rules and extension collections

Good to know:
- **Some sources need an API key**, for example Artificial Analysis and Glama (both free), Replicate, AWS Bedrock, and most provider catalogues. They show a "Needs a key" badge, and a sync skips them until you add the key.
- **Civitai** needs no key. It is not available in some countries, and its sync fails there.
- **The official MCP registry list is partial.** The app reads the latest version of up to 10,000 servers. The full registry is larger.

See [docs/ROADMAP.md](docs/ROADMAP.md) for what is live, what is next, and which sources are left out and why.

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `↓` or `J`, `↑` or `K` | Next or previous row |
| `Enter` | Open the details |
| `Space` or `X` | Select or clear the row |
| `Esc` | Close the top dialog, then the detail panel |
| `/` or `Ctrl+F` | Go to the search field |
| `R` | Sync |
| `Ctrl+,` | Open Settings |
| `?` | Show the shortcuts and the search syntax |

### AI in a Sync

A sync uses no AI unless you switch it on. AI discovery (asks your provider for new models) and the AI safety check (looks for adult content the keyword filter missed) each have a switch in **Settings > API Config**. Your provider may charge for them. The safety check asks before each run.

To use your own AI server, add it in the same place. The app asks you to allow that exact address first. See [SECURITY.md](SECURITY.md).

### Agent Access (MCP)

Your own AI agents can read the database and fill its gaps. Turn it on in **Settings > Agent Access**. The app then runs a local MCP server at `http://127.0.0.1:47821/mcp` (localhost only, while the app is open). There are three ways to connect an agent:

- **One click.** The panel lists the agents it finds (Claude Code, Claude Desktop, Codex, Cursor, Windsurf, VS Code, Kiro, LM Studio, Gemini CLI, Hermes Agent). Ollama runs these agents, so connecting them covers Ollama too. **Connect** writes the entry into that agent's MCP config. Other settings are kept, and the file is backed up the first time.
- **Sign in.** Give any MCP client just the URL. It opens your browser, the app asks you to **Allow**, and the client gets its own token (OAuth 2.1 with PKCE). Revoke all sign-ins from the panel.
- **By hand.** Copy the Claude Code command or the JSON block, which carry the static token.

| Tool | What it does |
|------|--------------|
| `db_stats` | Counts, top domains, providers and sources, and how many models have gaps |
| `search_models`, `get_model` | Find models by text, domain, provider, source, licence or downloads |
| `find_incomplete_models` | Models missing provider, licence, parameters, context window, dates, tags or description |
| `search_mcp_servers`, `get_mcp_server`, `search_skills`, `get_skill` | Browse the MCP and skills directories |
| `compare_models` | Line up 2 to 6 models: licence, size, context, hosting, prices, benchmarks |
| `enrich_model`, `enrich_mcp_server`, `enrich_skill` | Add checked facts to a record, with an evidence URL |
| `add_model`, `add_mcp_server` | Add a record the database lacks, or merge into a match |
| `get_validation_queue` | Records worth checking (gaps, inconsistent facts, flags, stale checks) and what to check |
| `submit_validation` | Record a check: confirmed, corrected (applies the fix) or flagged (you decide) |

Agent writes go through the same merge as a sync. Hand edits are never overwritten, list fields are added to, and each record credits `mcp-agent` and keeps the evidence link. The models list is saved to History before an agent's first change to it, so you can roll model edits back. MCP server and skill edits have no History snapshot.

**Trust.** Choose **Apply agent edits directly** or **Queue for my review**. In review mode each edit waits for you, with who proposed it, the before and after values and the evidence, until you approve or reject it. Flags from agents wait too: keep the record or remove it. When an edit or flag arrives, the app opens its review pop-up. Close it to deal with it later; **Open review** in Agent Access opens it again.

Each connection has an access level:

| Level | What it can do |
|-------|----------------|
| Read and write | Search, read, and send edits (applied or queued, as above). The default. |
| Read only | Search and read. It cannot see or run any tool that changes data. |
| Read-write, can approve in chat | As read and write, and the review view in that agent's chat shows **Approve** and **Reject** (or **Keep** and **Remove** for a flag). |

Approving in chat is off until you choose it for a connection. The app cannot tell a click in the view from a call by the agent itself, so choose it only for agents you trust. The buttons call `review_change`, which is marked for views only, so hosts that follow the MCP Apps spec hide it from the agent. Every other connection sees the same view read only, with a note to approve in AI Model DB, and `review_change` refuses it.

**Output.** Every tool publishes an output schema, and results link the records they mention as resources (`aimodeldb://model/<id>`, `aimodeldb://mcp-server/<id>`, `aimodeldb://skill/<id>`). Agents can also list and read records as MCP resources. Under **Output**, pick JSON or Markdown text, compact or full rows, and which model fields search results carry. Three prompts show up as slash commands in most agents: `/enrich-gaps`, `/validate-licences` and `/compare-models`.

**Views.** Agents that support the MCP Apps extension show a model card, a comparison table, a validation review whose Confirm and Flag buttons call the server back, and a review card for each agent write (before and after, evidence, and Approve and Reject for trusted connections). Command-line agents get the same results as text.

---

## NSFW Filtering Note

>[!IMPORTANT]
> While AI Model DB includes robust NSFW filtering (keywords in the metadata, plus an optional AI check), **some NSFW models may still slip through** if their names and metadata contain no flagged keywords.
>
> If you require a **100% SFW environment** (e.g., for workplace use), we strongly recommend **disabling the CivitasBay and Civitai data sources** in Settings, as these sources contain the highest volume of unfiltered user-generated content.

---

## macOS Installation

> **Note**: When first opening the app on macOS, you may see an error saying **"AI Model DB is damaged and can't be opened"**. This is because the app is not signed with an Apple Developer certificate.

### Fix: Remove Quarantine Attribute

Open **Terminal** and run:

```bash
xattr -cr /Applications/AI\ Model\ DB.app
```

After running this command, you should be able to open the app normally.

### Alternative: Right-Click to Open

1. Right-click (or Control-click) on the app in Finder
2. Select **Open** from the context menu
3. Click **Open** in the dialog that appears

---

## Development

### Prerequisites

- Node.js 22+ (the version CI uses)
- npm or yarn

### Setup

```bash
# Clone the repository
git clone https://github.com/Jeremy8776/AIModelDB.git
cd AIModelDB

# Install dependencies
npm install

# Run in development mode
npm run electron:dev
```

### Build Installers

```bash
# Windows
npm run electron:build:win

# macOS  
npm run electron:build:mac

# Linux (AppImage)
npm run electron:build:linux

# All platforms
npm run electron:build
```

---

## Tech Stack

| Technology | Purpose |
|------------|---------|
| Electron | Desktop application framework |
| React 19 | UI framework |
| TypeScript | Type safety |
| Vite | Build tool |
| TailwindCSS | Styling |
| electron-updater | Auto-updates |
| electron-builder | Installer creation |
| Model Context Protocol | Local server for Agent Access |

---

## License

MIT License - See [LICENSE](LICENSE) for details.

---

## Disclaimer

**IMPORTANT: READ BEFORE USE**

This software is provided "as is", without warranty of any kind, express or implied. By using AI Model DB, you acknowledge and agree to the following:

### Data Sources and Terms of Service

AI Model DB is a **tool** that facilitates access to publicly available APIs and data sources. The software itself does not host, store, or redistribute any model data on behalf of users.

**Users are solely responsible for:**
- Reviewing and complying with the Terms of Service of each data source they choose to enable
- Ensuring their use of aggregated data complies with applicable laws and regulations
- Obtaining any necessary permissions or licenses for their intended use of the data
- Respecting rate limits and fair usage policies of third-party services

**The developers of AI Model DB:**
- Do not guarantee the accuracy, completeness, or availability of any third-party data
- Are not responsible for any changes to third-party APIs or Terms of Service
- Do not endorse or verify any models, content, or information retrieved through this software
- Accept no liability for any damages arising from the use or inability to use this software

### Third-Party Services

This software connects to third-party services including but not limited to Hugging Face, Civitai, OpenModelDB, and Artificial Analysis. These services are owned and operated by their respective companies and are subject to their own terms, privacy policies, and usage restrictions.

**Each data source may have different terms regarding:**
- Commercial vs. non-commercial use
- Data aggregation and redistribution
- API usage limits and authentication requirements
- Geographic restrictions

Users must independently verify compliance with each service's current terms before enabling data synchronization.

### No Legal Advice

Nothing in this software or documentation constitutes legal advice. If you have questions about the legality of your intended use, consult with a qualified legal professional.

### Indemnification

By using this software, you agree to indemnify and hold harmless the developers from any claims, damages, or expenses arising from your use of the software or violation of any third-party terms of service.

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting PRs. To report a security issue, see [SECURITY.md](SECURITY.md).

---

<p align="center">
  Built with care for the AI community
  <br><br>
  <a href="https://github.com/Jeremy8776/AIModelDB/issues">Report Bug</a>
  ·
  <a href="https://github.com/Jeremy8776/AIModelDB/issues">Request Feature</a>
  ·
  <a href="https://github.com/Jeremy8776/AIModelDB/releases">Changelog</a>
</p>
