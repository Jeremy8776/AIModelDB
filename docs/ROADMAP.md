# Roadmap

Last updated: 01/01/2027.

## Done in 0.9.0

| Item | Result |
| --- | --- |
| Decision models category | New `Decision` domain: RL and robot policies, tabular and time-series predictors, recommenders, guard / moderation classifiers. |
| Multimodal labelled as VLM | New `Multimodal` domain. `VLM` is now only for dedicated vision-language models. One shared classifier (`src/services/api/utils/domain-utils.ts`). |
| Stored labels could not change | Merge now lets the more specific label win, so a re-sync fixes old records. Hand-edited domains are kept. |
| Open "coming soon" sources | 12 sources live (see below). |
| Cross-source merge | One merge path. Every source credited, blanks filled, nothing scrubbed. OpenRouter "Vendor: Name" now matches other sources. |
| Full sync and fill gaps | Button in the Validate dialog. Full re-pull of every source, plus a collapse of stored duplicates. |
| Descriptions from several sources | The fuller text wins in one language. A generated one-liner no longer replaces prose. |
| Refinements | One domain list for filters, editor and schema. Duplicate GitHub classifier removed. Shared MCP id and GitHub helpers. "inkling" no longer matches "kling". |

### Sources opened

| Tab | Source | Key needed |
| --- | --- | --- |
| Models | Google Gemini API | Google key (Settings > API Config) |
| Models | Cohere | Cohere key (Settings > API Config) |
| Models | NVIDIA NIM | No |
| Models | ONNX Model Zoo | No |
| MCP | Smithery. Removed in January 2027: the service closed on 31/10/2026 | No |
| MCP | crates.io | No |
| MCP | Awesome MCP Lists (about 5,000 servers) | No |
| MCP | MCP Reference Servers | No (GitHub token raises the rate limit) |
| Skills | Awesome CursorRules | No (GitHub token raises the rate limit) |
| Skills | Cline Rules | No (GitHub token raises the rate limit) |
| Skills | System Prompt Repos | No (GitHub token raises the rate limit) |
| Skills | Goose Extensions | No |

### Sources opened after 0.10.0

Every planned source was checked on 27/12/2026. These 24 had data the app can use.

| Tab | Source | Key needed |
| --- | --- | --- |
| Models | Kaggle Models (first 500) | No |
| Models | TensorFlow Hub (now on Kaggle) | No |
| Models | Qualcomm AI Hub | No |
| Models | Apple Core ML | No |
| Models | PyTorch Hub | No (GitHub token raises the rate limit) |
| Models | Replicate (first 1,000) | Replicate token (on the source card) |
| Models | Azure AI Foundry (models Azure hosts itself, not its 16,000 Hugging Face copies) | No |
| Models | AWS Bedrock (US East list) | Amazon Bedrock API key (on the source card) |
| Scores | LMArena | No |
| Scores | Open LLM Leaderboard (closed in 2025, fixed list) | No |
| Scores | LiveBench | No (GitHub token raises the rate limit) |
| Scores | MTEB (seven tasks, no overall score) | No |
| MCP | PulseMCP (first 5,000 of over 20,000) | No |
| MCP | Docker MCP Catalog (sets `imageVerified`) | No |
| MCP | Docker Hub (100 most pulled) | No |
| MCP | Cloudflare | No |
| MCP | Microsoft | No |
| MCP | Apify (MCP servers with at least five users, not scrapers) | No |
| Skills | Hugging Face Skills | No (GitHub token raises the rate limit) |
| Skills | Skills Directory (first 1,000) | No |
| Skills | AgentSkills.to (only skills with a description, off for new users) | No |
| Skills | Cursor Rules Awesome. Removed in January 2027: one npm package with one rule file | No |
| Skills | Awesome ChatGPT Prompts (an excerpt of each prompt, off for new users) | No |
| Skills | Aider Conventions | No (GitHub token raises the rate limit) |

In January 2027 models.dev came in (models, no key): one record per model with the price of its maker, which only
fills blanks. The GitHub source for models went, because it listed tools such as PyTorch and not models. No other
source comes in unless it fills a gap that was measured.

Score sources never add a model. They add scores to models that are already in the database.

## Agent Access (MCP)

Settings > Agent Access runs a local MCP server (`electron/mcp/`) so agents can read the database, enrich models, MCP servers and skills, and validate records. Tools run in the renderer (`src/services/mcp/`). Shipped: write tools for all three record kinds, a validation queue, a review queue with an in-app pop-up, per-connection read-only and approve-in-chat access, output schemas, resources, prompts and MCP Apps views. Possible next steps:

- **MCP 2026-07-28.** The current spec drops the initialize handshake (stateless requests, `server/discover`, `resultType`, cache hints). The server speaks 2025-11-25 and earlier today, which current clients still negotiate. Add the new era alongside.
- **Test the views in an MCP Apps host.** The views follow the 2026-01-26 extension spec and are unit-tested, but have not run inside a host yet.
- Agents as a benchmark source: a `record_benchmark` tool would cover other leaderboards without a dedicated source.

## Next

Ordered by value for effort.

1. **Test the new sources in the app.** They are unit-tested and were read live from a script, but not yet run inside Electron. Check Gemini, Cohere, Replicate and Bedrock with real keys. Replicate and Bedrock have never been read live.
2. **Full MCP registry.** The app reads the main vendors, the changes since the last sync (three days on a first one) and up to 1,000 new servers in each sync, and the search box can look in the whole registry. The registry holds about 114,000 servers, and PulseMCP over 20,000 (the app reads 5,000). Next is a full read with a filter: keep a server that another source also lists, and limit each publisher.
3. **Multimodal family list.** Sources with no capability data (bare OpenAI-style lists) use a hand-kept name pattern. Replace it when those sources expose modalities.

## Not in the app

The app lists only sources that work, so there are no "Soon" entries (product decision, 27/12/2026). These were on the list and came off. Each can come back when its reason goes away.

| Reason | Sources |
| --- | --- |
| Needs product sign-off (see `CONTRIBUTING.md`) | ModelScope (it has a working public API), RunComfy |
| Service is gone | AgentSkillHub, Agent Skills Wiki, MCP.run, Continue Hub |
| Needs an account, and its docs show no way to list models or servers with a simple key | Vertex AI Model Garden (Google login), Roboflow Universe, Leonardo.Ai, Zapier, OpenAI GPT Store |
| Lists app integrations, not MCP servers | Composio, ACI.dev, Pipedream |
| No public API found | Tensor.art, LiblibAI, Shakker, PromptHero (models and prompts), Mage.space, Vellum, MCP.so, MCP Atlas, PromptBase, FlowGPT, DevKit Market |
| Blocks automated requests, or its `robots.txt` excludes the API | MCP Market, Cursor Directory, MCP Store |
| Data does not fit | Semantic Scholar (papers), Papers With Code Archive (a 2025 snapshot), Pinokio (apps), CodeSOTA (no usable result on any of eight tasks), ClaudSkills (one 158 MB file), LangChain Hub (cannot be sorted, and the first results are adverts) |

## How to open a source

1. Write the fetcher with a pure, exported mapper. Add a test for the mapper. A leaderboard is a `BenchmarkSource` in `src/services/api/fetchers/benchmarks/`: it returns scores, not models.
2. Register it: `modelSources.ts` (models), `benchmarks/index.ts` (leaderboards), `mcpSourceJobs.ts` (MCP) or `skillSourceJobs.ts` (skills).
3. Add the host to `electron/security.js` and to `connect-src` in `index.html`.
4. Add it to `src/services/sources/entitySources.ts` with `status: 'available'`. This is the switch that makes it run. Do not add a source before it works.
