# Roadmap

Last updated: 10/12/2026. Branch for the current batch: `chore/sweep-followups`.

## Done in this batch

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

## Agent Access (MCP)

Settings > Agent Access runs a local MCP server (`electron/mcp/`) so agents can read the database, enrich models, MCP servers and skills, and validate records. Tools run in the renderer (`src/services/mcp/`). Shipped: write tools for all three record kinds, a validation queue, a review queue with an in-app pop-up, per-connection read-only and approve-in-chat access, output schemas, resources, prompts and MCP Apps views. Possible next steps:

- **MCP 2026-07-28.** The current spec drops the initialize handshake (stateless requests, `server/discover`, `resultType`, cache hints). The server speaks 2025-11-25 and earlier today, which current clients still negotiate. Add the new era alongside.
- **Test the views in an MCP Apps host.** The views follow the 2026-01-26 extension spec and are unit-tested, but have not run inside a host yet.
- **History for MCP servers and skills.** History snapshots cover the models list only. Review mode is the safety net for the other two lists today.
- Agents as a benchmark source: a `record_benchmark` tool would cover item 6 below without a dedicated fetcher.

## Next

Ordered by value for effort.

1. **Test the new sources in the app.** They are unit-tested against real payloads, but not yet run inside Electron. Check Gemini and Cohere with real keys.
2. **Show "needs a key" in the source list.** Key-gated model sources (Gemini, Cohere, Groq, and others) skip quietly when the key is missing. Add a badge and a link to API Config.
3. **Replicate** (models). Needs a token field. The API is paged and large, so cap it like Smithery.
4. **PulseMCP** (MCP). The v0beta API was retired in 2026. Port to the v0.1 API.
5. **Docker MCP Registry** (MCP). One `server.yaml` per folder in `docker/mcp-registry`. Sets `imageVerified`.
6. **Benchmark sources** (LMArena, Open LLM Leaderboard, MTEB, LiveBench). These add scores to existing models, not new records. Needs a "benchmark enricher" path, not a fetcher.
7. **Awesome ChatGPT Prompts** (skills). The CSV is 12 MB. Needs streaming or a capped read.
8. **`cargo` package type** for crates.io servers, so the Quick Start panel can show `cargo install`.
9. **Multimodal family list.** Sources with no capability data (bare OpenAI-style lists) use a hand-kept name pattern. Replace it when those sources expose modalities.

## Not planned yet

- AWS Bedrock, Azure AI Foundry, Vertex Model Garden: need cloud credentials and signed requests. Poor fit for a desktop key field.
- Marketplaces with no public API (Tensor.art, LiblibAI, Shakker, PromptBase, FlowGPT, GPT Store): scraping only, and terms are unclear.
- ModelScope: disabled by product scope.

## How to open a source

1. Write the fetcher with a pure, exported mapper. Add a test for the mapper.
2. Register it: `SyncOrchestrator.ts` (models), `useMCPServers.ts` (MCP) or `useSkills.ts` (skills).
3. Add the host to `electron/security.js` and to `connect-src` in `index.html`.
4. Set `status: 'available'` in `src/services/sources/entitySources.ts`. This is the switch that makes it run.
