<p align="center">
  <img src="docs/art/banner.svg" alt="AI Model DB. AI models, MCP servers and skills, in one list. The list runs past, stops, and one row opens into the name." width="100%">
</p>

AI Model DB collects AI models, MCP servers and agent skills from more than 60 sources into one database on your computer. Search it, compare
licences and prices, correct what is wrong, and let your own AI agents use it too.

<p align="center">
  <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB-Setup.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB.dmg"><b>macOS</b></a>
  &nbsp;·&nbsp; <a href="https://github.com/Jeremy8776/AIModelDB/releases/latest/download/AI-Model-DB.AppImage"><b>Linux</b></a>
  &nbsp;·&nbsp; <a href="CHANGELOG.md">What is new</a>
</p>

<p align="center">
  <img src="docs/art/demo.gif" alt="Animation of the app. Someone searches for language models with an MIT licence from OpenRouter, and 16 of 12,167 models stay in the list. They open DeepSeek V4 Pro and see its licence and scores. An edit from an agent appears in a review list: parameters, now none, proposed 1.6T, with a link to the evidence. They approve it, and the model shows 1.6T." width="100%">
</p>

<p align="center"><sub>The real app, with real records. The mouse, the timing and the agent's edit are staged. The fact in the edit is real, and comes from the model's own page.</sub></p>

## Your first sync

1. Install the app and open it. A short setup asks which sources you want.
2. Skip the API keys if you have none. 47 of the 63 sources work without one.
3. Press **Sync**, or the `R` key. You can cancel at any time, and what was already added stays.
4. Press `/` and search. For example: `domain:ImageGen license:MIT downloads:>500`

<p align="center">
  <img src="docs/art/models.png" alt="The Models tab, searched for models from OpenRouter with at least 500,000 downloads. Each row has the name, the sources, the release date, the domain, the price and the licence. More filters are on the left." width="100%">
</p>

<p align="center"><sub>One sync on 28/12/2026, with no API keys and no Civitai or CivitasBay: 12,167 models, 21,860 MCP servers and 8,523 skills.</sub></p>

> [!IMPORTANT]
> **Your system will warn you**, because the installers have no commercial code signing certificate.
> - **Windows** may show a SmartScreen warning. Choose **More info**, then **Run anyway**.
> - **macOS** may say the app "is damaged and can't be opened". Move it to Applications, then run this in Terminal:
>   `xattr -cr "/Applications/AI Model DB.app"`
>
> You can [check that a download is genuine](SECURITY.md#update-and-download-verification) first.

## What is in it

| | Where it comes from | For example |
|---|---|---|
| **Models** | 34 sources | Hugging Face, OpenRouter, Ollama, Civitai, Kaggle, Azure AI Foundry, and the catalogues of OpenAI, Anthropic, Google and others |
| **MCP servers** | 15 sources | The official MCP registry, npm, PyPI, Docker, Smithery, Glama and PulseMCP |
| **Skills and rules** | 14 sources | Anthropic and Hugging Face skills, Cursor and Cline rules, Goose extensions and prompt collections |

<p align="center">
  <img src="docs/art/tabs.gif" alt="Animation. One search for the word speech, seen in the three tabs: 800 models with prices and licences, 106 MCP servers with how to run them and what they need, and 21 skills with their type and origin." width="80%">
</p>

<p align="center"><sub>One search looks in all three lists. Here it is the word "speech".</sub></p>

Four of the model sources are leaderboards: LMArena, Open LLM Leaderboard, LiveBench and MTEB. They add scores to models you already have, and
never add a model.

- **Some sources need a key.** They show a "Needs a key" badge, and a sync skips them until you add it. Keys for Artificial Analysis and Glama are free.
- **Some lists are partial.** The app reads up to 10,000 servers from the official MCP registry, for example, and the registry holds more. The
  sync message says when a list is not complete.
- **Civitai is not available in some countries.** Its sync fails there.

The [roadmap](docs/ROADMAP.md) says what comes next, and which sources are left out and why.

## Make it yours

<img src="docs/art/details.png" alt="The facts of DeepSeek V4 Pro in one record: dates, context size, six LiveBench scores, downloads, tags, and buttons that open it at Azure AI Foundry, Hugging Face and OpenRouter." width="300" align="right">

- **Your edits stay.** A sync fills in the fields you did not touch, and never replaces what you changed by hand.
- **One model, one row.** The same model from several sources becomes one record, with a link to each source.
- **Deleted means deleted.** What you delete does not come back with the next sync, and History can roll the models back.
- **In and out.** Export JSON, CSV, TSV, YAML, XML or Markdown. A full export holds everything in one file, and an import restores it.
- **In your language.** The app comes in ten languages. Model texts in Chinese, Japanese or Korean are translated into English during a sync.

<br clear="both">

## Let your agents use it

Turn on **Settings > Agent Access**, and Claude Code, Cursor, Codex and other agents can use the database over MCP.

| You can ask an agent to | How it works |
|---|---|
| Find and compare | It searches models, MCP servers and skills, and lines up to six models side by side |
| Fill the gaps | It looks for records with missing facts and adds them, each with a link to the evidence |
| Check the facts | It works through a queue of doubtful records, and confirms, corrects or flags each one |

**Connect** sets up the agents it finds on your computer. They share one connection, so they also share one access level, such as read
only. An agent that signs in by itself gets its own. You also choose whether edits apply at once or wait for your review. The server is off by
default and listens on this computer only.

<p align="center">
  <img src="docs/art/review.png" alt="The review list with one edit from Claude Code to DeepSeek V4 Pro. The field parameters goes from none to 1.6T, with a link to the evidence, and buttons to approve or reject it." width="80%">
</p>

<p align="center"><sub>An edit that waits for your review. This one is staged: no agent was connected.</sub></p>

[Agent Access](docs/AGENT-ACCESS.md) has every tool, access level and way to connect.

## AI, only when you ask

The app works without any AI. If you want it, use a key for OpenAI, Anthropic, Google, DeepSeek, Perplexity, OpenRouter or Cohere, run
Ollama on your own computer, or add a server of your own.

| | |
|---|---|
| **Validation** | Fills blank fields and never replaces a value. It runs only when you start it |
| **Discovery** | Asks your provider for new models during a sync. Off until you switch it on |
| **Safety check** | Looks for adult content that the keyword filter missed. Off until you switch it on, and it asks before each run |

Your provider may charge for these.

## Safety and privacy

> [!WARNING]
> **The adult content filter can miss things.** It reads names, descriptions and tags, not pictures. If you need a list that is safe
> for work, switch off **Civitai** and **CivitasBay** in Settings. Most of that content comes from them.

| | |
|---|---|
| **Your data** | The database stays on your computer. There is no account and no telemetry |
| **Your keys** | The desktop app encrypts them with the key store of your system, and warns you if there is none. A key goes only to the service it belongs to |
| **The internet** | The app talks to the sources you switched on, the AI provider you set up, Google Translate for the translations, Google Fonts, and GitHub for updates |
| **Updates** | Windows and Linux check the signature before they install one. macOS opens the download page |

[SECURITY.md](SECURITY.md) has the details, and how to report a problem.

## Keyboard

The ones worth learning first are `/` search, `J` and `K` to move, `Enter` to open the details and `R` to sync.

<details>
<summary><b>All shortcuts</b></summary>

| Key | What it does |
|---|---|
| `↓` or `J`, `↑` or `K` | Next or previous row |
| `Enter` | Open the details |
| `Space` or `X` | Select or clear the row |
| `Esc` | Close the top dialog, then the detail panel |
| `/` or `Ctrl + F` | Go to the search field |
| `R` | Sync |
| `Ctrl + ,` | Open Settings |
| `?` | Show the shortcuts and the search syntax |

</details>

## More

| Page | What is in it |
|---|---|
| [Agent Access](docs/AGENT-ACCESS.md) | Connecting agents, every tool, reviews and access levels |
| [Security](SECURITY.md) | Where data and keys are kept, what goes online, and how downloads are verified |
| [Roadmap](docs/ROADMAP.md) | Every recent source, what comes next, and what is left out |
| [Technical reference](docs/REFERENCE.md) | How the code is laid out |
| [Ecosystem](docs/ECOSYSTEM.md) | How it fits with [Context Engine](https://github.com/Jeremy8776/Context-Engine) and [DRAM](https://github.com/Jeremy8776/DRAM) |
| [Changelog](CHANGELOG.md) | What changed in each version |

<details>
<summary><b>Run it from source</b></summary>

You need [Node.js](https://nodejs.org) 22 or newer, and git.

```sh
git clone https://github.com/Jeremy8776/AIModelDB.git
cd AIModelDB
npm install
npm run electron:dev
```

Run the unit tests with `npm test`. To build an installer, use `npm run electron:build:win`, `npm run electron:build:mac` or
`npm run electron:build:linux`.

The app is TypeScript and React in Electron, built with Vite and styled with Tailwind CSS. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you
send a pull request.

The banner is made by `tools/scene_aimodeldb.py` in [Jeremy8776/Jeremy8776](https://github.com/Jeremy8776/Jeremy8776/tree/main/tools).
The pictures of the app are made by `node docs/art/records.mjs`, which runs a sync, and then `node docs/art/screens.mjs`. They need Microsoft Edge
and [ffmpeg](https://ffmpeg.org), and do not touch the data of an installed app.

</details>

<details>
<summary><b>Disclaimer: read before use</b></summary>

This software is provided "as is", without warranty of any kind, express or implied. By using AI Model DB, you acknowledge and agree to the following.

**Data sources and terms of service.** AI Model DB is a tool that facilitates access to publicly available APIs and data sources. The software
itself does not host, store, or redistribute any model data on behalf of users.

Users are solely responsible for:

- Reviewing and complying with the Terms of Service of each data source they choose to enable
- Ensuring their use of aggregated data complies with applicable laws and regulations
- Obtaining any necessary permissions or licenses for their intended use of the data
- Respecting rate limits and fair usage policies of third-party services

The developers of AI Model DB:

- Do not guarantee the accuracy, completeness, or availability of any third-party data
- Are not responsible for any changes to third-party APIs or Terms of Service
- Do not endorse or verify any models, content, or information retrieved through this software
- Accept no liability for any damages arising from the use or inability to use this software

**Third-party services.** This software connects to third-party services including but not limited to Hugging Face, Civitai, OpenModelDB, and
Artificial Analysis. These services are owned and operated by their respective companies and are subject to their own terms, privacy policies,
and usage restrictions. Each data source may have different terms regarding commercial vs. non-commercial use, data aggregation and
redistribution, API usage limits and authentication requirements, and geographic restrictions. Users must independently verify compliance with
each service's current terms before enabling data synchronization.

**No legal advice.** Nothing in this software or documentation constitutes legal advice. If you have questions about the legality of your
intended use, consult with a qualified legal professional.

**Indemnification.** By using this software, you agree to indemnify and hold harmless the developers from any claims, damages, or expenses
arising from your use of the software or violation of any third-party terms of service.

</details>

## Help and licence

Found a bug or miss something? [Open an issue](https://github.com/Jeremy8776/AIModelDB/issues).

MIT licence. See [LICENSE](LICENSE). You are responsible for following the terms of each source you switch on. The disclaimer above has the details.
