# Roadmap

Last updated: 27/12/2026.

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
| MCP | Smithery (top 1,000 by use) | No |
| MCP | crates.io | No |
| MCP | Awesome MCP Lists (about 5,000 servers) | No |
| MCP | MCP Reference Servers | No (GitHub token raises the rate limit) |
| Skills | Awesome CursorRules | No (GitHub token raises the rate limit) |
| Skills | Cline Rules | No (GitHub token raises the rate limit) |
| Skills | System Prompt Repos | No (GitHub token raises the rate limit) |
| Skills | Goose Extensions | No |

### Sources opened after 0.10.0

Every planned source was checked on 27/12/2026. These 20 had public data the app can use.

| Tab | Source | Key needed |
| --- | --- | --- |
| Models | Kaggle Models (first 500) | No |
| Models | TensorFlow Hub (now on Kaggle) | No |
| Models | Qualcomm AI Hub | No |
| Models | Apple Core ML | No |
| Models | PyTorch Hub | No (GitHub token raises the rate limit) |
| Models | Replicate (first 1,000) | Replicate token (on the source card) |
| Scores | LMArena | No |
| Scores | Open LLM Leaderboard (closed in 2025, fixed list) | No |
| Scores | LiveBench | No (GitHub token raises the rate limit) |
| MCP | Docker MCP Catalog (sets `imageVerified`) | No |
| MCP | Docker Hub (100 most pulled) | No |
| MCP | Cloudflare | No |
| MCP | Microsoft | No |
| MCP | Apify (MCP servers only, not scrapers) | No |
| Skills | Hugging Face Skills | No (GitHub token raises the rate limit) |
| Skills | Skills Directory (first 1,000) | No |
| Skills | AgentSkills.to (first 5,000) | No |
| Skills | Cursor Rules Awesome | No |
| Skills | Awesome ChatGPT Prompts (an excerpt of each prompt) | No |
| Skills | Aider Conventions | No (GitHub token raises the rate limit) |

Score sources never add a model. They add scores to models that are already in the database.

## Agent Access (MCP)

Settings > Agent Access runs a local MCP server (`electron/mcp/`) so agents can read the database, enrich models, MCP servers and skills, and validate records. Tools run in the renderer (`src/services/mcp/`). Shipped: write tools for all three record kinds, a validation queue, a review queue with an in-app pop-up, per-connection read-only and approve-in-chat access, output schemas, resources, prompts and MCP Apps views. Possible next steps:

- **MCP 2026-07-28.** The current spec drops the initialize handshake (stateless requests, `server/discover`, `resultType`, cache hints). The server speaks 2025-11-25 and earlier today, which current clients still negotiate. Add the new era alongside.
- **Test the views in an MCP Apps host.** The views follow the 2026-01-26 extension spec and are unit-tested, but have not run inside a host yet.
- **History for MCP servers and skills.** History snapshots cover the models list only. Review mode is the safety net for the other two lists today.
- Agents as a benchmark source: a `record_benchmark` tool would cover MTEB and other leaderboards without a dedicated source.

## Next

Ordered by value for effort.

1. **Test the new sources in the app.** They are unit-tested and were read live from a script, but not yet run inside Electron. Check Gemini, Cohere and Replicate with real keys. Replicate has never been read live.
2. **Full MCP registry.** The app reads the latest version of up to 10,000 servers and says the list is partial. The registry holds over 37,000. The MCP list needs speed work first.
3. **Sources that need a key of their own.** PulseMCP, Composio, Zapier, Roboflow and Leonardo refuse requests without one. Each needs a key field and an account to test with.
4. **MTEB** (scores). The results are Parquet files or thousands of small files. Needs a Parquet reader or a published summary.
5. **`cargo` package type** for crates.io servers, so the Quick Start panel can show `cargo install`.
6. **Multimodal family list.** Sources with no capability data (bare OpenAI-style lists) use a hand-kept name pattern. Replace it when those sources expose modalities.

## Not planned yet

- AWS Bedrock, Azure AI Foundry, Vertex Model Garden: need cloud credentials and signed requests. Poor fit for a desktop key field.
- Marketplaces with no public API (Tensor.art, LiblibAI, Shakker, PromptBase, FlowGPT, GPT Store): scraping only, and terms are unclear.
- ModelScope and RunComfy: disabled by product scope (see `CONTRIBUTING.md`). ModelScope has a working public API.
- Removed from the list on 27/12/2026, because the service is gone: AgentSkillHub (shut down 23/11/2026), Agent Skills Wiki (domain expired), MCP.run (its address now leads to another product, Turbo MCP) and Continue Hub (Continue was bought by Cursor, and the hub address no longer exists).
- Running, but with no usable list found: Mage.space, DevKit Market, Pipedream (its MCP address answers 503).
- Blocks automated requests: MCP Market, Cursor Directory. MCP Store has an API, but its `robots.txt` excludes it.
- Not a fit: Semantic Scholar (papers), Pinokio (apps), ACI.dev (app integrations), ClaudSkills (one 158 MB file), LangChain Hub (cannot be sorted by quality).

## How to open a source

1. Write the fetcher with a pure, exported mapper. Add a test for the mapper. A leaderboard is a `BenchmarkSource` in `src/services/api/fetchers/benchmarks/`: it returns scores, not models.
2. Register it: `modelSources.ts` (models), `benchmarks/index.ts` (leaderboards), `useMCPServers.ts` (MCP) or `useSkills.ts` (skills).
3. Add the host to `electron/security.js` and to `connect-src` in `index.html`.
4. Set `status: 'available'` in `src/services/sources/entitySources.ts`. This is the switch that makes it run.
