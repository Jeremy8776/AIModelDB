# Agent Access (MCP)

Your own AI agents can read the database, fill its gaps and check its records. This page has the detail behind the short version in the
[README](../README.md#let-your-agents-use-it).

Turn it on in **Settings > Agent Access**. It is off by default. The app then runs a local MCP server at `http://127.0.0.1:47821/mcp`. Only
this computer can reach it, and only while the app is running.

## Keep it running

Closing the window quits the app, and your agents lose the database. Switch on **Keep running in the background** in the same panel to change
that. Closing the window then hides it, and a tray icon offers **Open**, **Pause agents** and **Quit**. The whole database stays in memory.
In the installed app on Windows and macOS, a second switch starts the app hidden when you sign in. Both are off by default.

## Connect an agent

- **One click.** The panel lists the agents it finds: Claude Code, Claude Desktop, Codex, Cursor, Windsurf, VS Code, Kiro, LM Studio,
  Antigravity, Gemini CLI and Hermes Agent. Ollama runs these agents, so connecting them covers Ollama too. **Connect** writes the entry into that
  agent's MCP config, with a token that only this agent has. Other settings are kept, and the file is backed up the first time.
- **Sign in.** Give any MCP client just the URL. It opens your browser, the app asks you to **Allow**, and the client gets its own token
  (OAuth 2.1 with PKCE). You can revoke all sign-ins from the panel.
- **By hand.** Copy the Claude Code command or the JSON block. Both carry the shared token.

## Tools

| Tool | What it does |
|---|---|
| `db_stats` | Counts, top domains, providers and sources, and how many models have gaps |
| `search_models`, `get_model` | Find models by text, price, context, abilities, open weights, domain, provider, source, licence or downloads |
| `find_incomplete_models` | Models missing provider, licence, parameters, context window, dates, tags or description |
| `search_mcp_servers`, `get_mcp_server`, `search_skills`, `get_skill` | Browse the MCP servers and skills, with how they run, what setup they need and how to install them |
| `get_install_config` | The text that adds an MCP server to Claude Code, VS Code or a client that reads `mcpServers` JSON. Keys are placeholders. It changes no files |
| `compare_models` | Line up 2 to 6 models: licence, size, context, hosting, prices, benchmarks |
| `enrich_model`, `enrich_mcp_server`, `enrich_skill` | Add checked facts to a record, with an evidence URL |
| `add_model`, `add_mcp_server` | Add a record the database lacks, or merge it into a match |
| `get_validation_queue` | Records worth checking (gaps, inconsistent facts, flags, stale checks) and what to check |
| `submit_validation` | Record a check: confirmed, corrected (applies the fix) or flagged (you decide) |

Three prompts show up as slash commands in most agents: `/enrich-gaps`, `/validate-licences` and `/compare-models`.

## What happens to an agent's edit

Agent writes go through the same merge as a sync. Hand edits are never overwritten, list fields are added to, and each record credits
`mcp-agent` and keeps the evidence link.

The models list is saved to History before an agent's first change to it, so you can roll model edits back. MCP server and skill edits have
no History snapshot. For those two, review mode is the safety net.

### Apply or review

Choose **Apply agent edits directly** or **Queue for my review**. In review mode each edit waits for you, with who proposed it, the before
and after values and the evidence, until you approve or reject it. Flags from agents wait too: keep the record or remove it.

When an edit or flag arrives, the app opens its review pop-up. Close it to deal with it later. **Open review** in Agent Access opens it again.

### Access levels

Each connection has one. An agent that you set up with **Connect**, or that signs in, has a connection of its own: you can limit or revoke it
alone. Agents set up by hand use the shared token, so they are one connection with one level. An agent connected with version 0.11.1 or older
also uses the shared token until you press **Update** next to its name.

| Level | What it can do |
|---|---|
| Read and write | Search, read, and send edits, which are applied or queued as above. The default |
| Read only | Search and read. It cannot see or run any tool that changes data |
| Read-write, can approve in chat | As read and write, and the review view in that agent's chat shows **Approve** and **Reject** (or **Keep** and **Remove** for a flag) |

> [!WARNING]
> **Approving in chat is off until you choose it for a connection.** The app cannot tell a click in the view from a call by the agent
> itself, so choose it only for agents you trust.

The buttons call `review_change`, which is marked for views only, so hosts that follow the MCP Apps spec hide it from the agent. Every other
connection sees the same view read only, with a note to approve in AI Model DB, and `review_change` refuses it.

## Output and views

Every tool publishes an output schema, and results link the records they mention as resources (`aimodeldb://model/<id>`,
`aimodeldb://mcp-server/<id>`, `aimodeldb://skill/<id>`). Agents can also list and read records as MCP resources. Under **Output**, pick JSON
or Markdown text, compact or full rows, and which model fields search results carry.

Agents that support the MCP Apps extension show a model card, a comparison table, a validation review whose Confirm and Flag buttons call the
server back, and a review card for each agent write. Command-line agents get the same results as text.
