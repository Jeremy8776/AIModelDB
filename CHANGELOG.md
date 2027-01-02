# Changelog

All notable changes to this project will be documented in this file.


## [Unreleased]

## [0.12.2] - 2027-01-02

### Fixed
- The Console button no longer covers the filters or the last rows of the list.

## [0.12.1] - 2027-01-02

### Fixed
- The period menu in "What is new" opens above the tabs. Before, the tabs covered part of it.

## [0.12.0] - 2027-01-01

### Added
- **One search for all three tabs.** Each tab shows how many entries match, and the suggestions work with the keyboard. New filters: `context:`, `price:`, `size:`, `has:tools`, `is:open` and `is:retiring`. Agents search by the same rules.
- **A "What is new" view.** After a sync it shows what was added, and price or retirement changes of your favourites.
- **Sort by price, context, size and more**, and filter by context, price, size, open weights and tool use. The app says how many models were left out because no source gives the value.
- **Fits my memory.** Enter the memory of your computer, and models show if they should run on it. This is an estimate.
- More facts from OpenRouter: longest answer, tool use, cached prices, what the model was trained up to, and the day it retires.
- **Compare up to six models in one table**, with their scores and a mark on the best values. You can select them on different pages, and copy the table as Markdown.
- **Light theme**, and a theme that is light or dark with your system.
- **Get the data with one button.** The first sync needs no setup and no keys.
- **Embedding and Classifier domains.** About 2,200 models, most of them under Other, VLM or Fine-tune before, now have a domain that says what they do.
- **Each price names its source and the day it was read**, with a link. Prices for one model can differ a lot between its maker and a host.
- Ollama models name their maker and their licence.
- **Keep running in the background.** A switch in Settings > Agent Access keeps the app in the tray when you close the window, so your agents keep the database. It can also start when you sign in. Both are off at first.
- **Each agent has its own token and access level.** You can limit or remove one agent without the others. Agents you connected before keep working, and get their own token when you press Update.
- **Antigravity** can be connected with one button.
- **Copy the config of an MCP server** for Claude Code, for VS Code, or as the JSON block that most other programs read. The keys it needs are blanks to fill in. Agents can ask for the same config.
- Agents find records faster: they can search by the same filters as you, and ask for only the fields they need.
- **History for MCP servers and skills.** The app saves a copy before each sync and before the first edit of an agent, and you can go back to it. It also saves your current list before you restore an older one.
- **Search the whole MCP registry.** When your list does not have a server, a button looks in the official registry. Nothing is sent before you press it.
- **models.dev as a source.** It gives the maker's own price, the context size and the longest answer of 741 models. It fills blanks and never replaces a fact.
- A message with Try again, Restore and Start empty when the database cannot be read.
- **Select and delete MCP servers and skills**, as you can with models. The bar at the bottom exports or deletes what you selected, and Undo brings it back. Deleted entries do not return with the next sync.
- **Report a problem.** A button on the error screens, on failed syncs and in Settings > System opens a form on GitHub with your app version and system. You read it before you send it. Nothing is sent by itself.
- **A log file on your computer.** It holds errors and the progress of syncs, without keys or your name. Settings > System opens its folder.
- The app remembers the size and place of its window.
- The app looks for a new version once a day while it is open, not only at the start.
- A switch for Google Translate in Settings > Data Sources.
- A [privacy page](docs/PRIVACY.md) and a [code signing policy](docs/CODE-SIGNING.md).

### Removed
- **Smithery.** The service closed on 31/10/2026. Servers that only Smithery listed are removed, and so are its dead addresses on other servers.
- **CivitasBay.** It is a torrent index with a lot of adult content. Models that only it listed are removed.
- **GitHub as a source of models.** It listed tools such as PyTorch and LangChain, and not models. GitHub stays a source of MCP servers and skills.
- The cursor-rules-awesome source, which held one file, and Apify servers with fewer than five users.
- Personal uploads on Kaggle, which are mostly copies, and the "latest" entries of OpenRouter, which point at another model.
- In all of these, favourites and entries you edited stay.

### Changed
- **MCP servers are in order of trust**: servers from their own vendor first, then those that several sources list. Retired servers are hidden, with a filter to show them.
- **The MCP registry is read by usefulness.** The app reads the main vendors, the changes since the last sync (three days on a first one) and up to 1,000 new servers, and not the first 10,000 names.
- **Syncs are faster.** MCP servers and skills are read from four sources at a time. In a test, all MCP sources took 11 seconds and not 28. Ollama models show at once, and their context sizes and licences follow.
- OpenModelDB and the closed Open LLM Leaderboard are read again only where something changed.
- PyPI now gives the most downloaded MCP servers, with their downloads, and GitHub the most starred ones. Before, they came in the order of the alphabet or of the last change.
- **AgentSkills.to and Awesome ChatGPT Prompts are off for new users.** Together they made up almost three quarters of the skills. Your own setting does not change.
- The app gives its own name and version to every server it reads. For pictures it posed as a browser before.
- When GitHub asks for a short wait, the sync waits and goes on.
- `R` and Sync Now in Settings sync models, MCP servers and skills, like the Sync button. They synced only models before.
- Validate starts with the 25 most downloaded records that miss something, not with the whole database. Without an AI provider it says so, and takes you to the settings.
- Delete Database is only in Settings now, not in the toolbar.
- After Add Model, the form closes and the new model opens.
- In a small window, the details lie over the table. A narrow table hides columns, so that names stay readable.
- **The three tabs work the same.** Table, keyboard, empty and loading screens, and the details of an entry look and behave alike. The buttons of the details stay at the top when you scroll.
- The box in the table header selects the page you see. Selected rows on other pages stay selected.
- **Translation is off for new users**, and the setup asks once. Model texts go to Google only when it is on. Your own setting does not change.
- **Windows installs without administrator rights**, for your own user. An install for all users stays as it is.
- The fonts of the Retro and Sketch themes are inside the app. It no longer contacts Google Fonts.
- The app runs on Electron 45, and keeps your saved keys.
- The macOS app has an ad-hoc signature. The README and the release page give the steps that work on current macOS.
- The page details and `llms.txt` say what the app is now: a local database of AI models, MCP servers and agent skills.
- **Civitai is off for new users**, because much of its content is for adults. Your own setting does not change.
- The licence is now the plain MIT licence. The notes on data sources are information only, in [docs/DISCLAIMER.md](docs/DISCLAIMER.md).
- Exchange rates are from 01/01/2027, and Settings shows that date. The yen rate was far off.
- **Turn off a blocked source from the sync message.** When a source is not available in your country, as Civitai is in the UK, the message has a button that turns it off.
- The sync message no longer lists Kaggle, TensorFlow Hub, Replicate, PulseMCP, Skills Directory and AgentSkills.to only because they hold more than the app reads. Settings > Data Sources gives the limit of each one, and the log of a Models sync still says when one is reached.

### Fixed
- Dark styles followed the setting of Windows, not the theme of the app. Many coloured borders and tints did not show at all.
- The Retro theme was too wide for its table, and Sketch had a grey header.
- Sketch and Retro did not show which tab and which row was open, and some buttons had text in the colour of their background. A corrected theme now also reaches you when it was already switched on.
- In Arabic, long names lost their start and not their end.
- Typing in the search was slow in a large database.
- **A database that could not be read looked empty**, and the next save could replace it. The app now tries again, saves nothing until the data is read, and tells you.
- A model you removed could come back after a restart when a save was slow.
- Sizes such as 0.6B were read as 6B. The app now reads decimals and uses the count that Hugging Face publishes.
- Open models from OpenRouter, Mistral, Cohere, AWS Bedrock and other hosts said "Proprietary". They now show their own licence, or Unknown.
- Speech, audio, video and 3D models from Hugging Face were often filed under the wrong domain.
- The scrollbar of the filters is inside their panel, and the heading stays in view.
- The "stdio" filter for MCP servers found nothing. It now reads the packages too.
- MCP servers without any setup information had a green "No setup" label. They now show a dash.
- A server whose registry entry had an empty repository field was left out, such as those of Hugging Face and New Relic.
- Many MCP servers had a name such as "mcp" or "server" that did not say what they are. They now show their publisher too.
- Free models showed a price of $0.000000, and "webgpu" and similar tags showed as a memory size.
- The context window of a model depended on which source answered last. Image and video models no longer show one.
- More than 500 older models on Hugging Face had 02/03/2022 as their release date, which is only the day the site started to record dates.
- When an MCP server moved to a new address, the old one stayed in the list.
- The app corrects the entries you already have when it starts. Fields you edited stay as they are.
- Leaderboard scores from Hugging Face (MTEB, LMArena, Open LLM Leaderboard) could go missing when the server left one request open. The app now asks again after 15 seconds, up to three times.
- A source that was slow to answer was reported as "Check your internet connection". The message now says that it did not answer in time, and says so when only part of the list is missing.
- The description and pictures from Hugging Face did not load for a model that another source, such as OpenRouter, had listed first.
- In the review of agent changes, the headings Field, Now and Proposed, and the headings of the change log in the validation results, did not line up with their columns.
- **When the page of the app crashes, it loads again by itself.** After three crashes in ten minutes it asks you first. Before, the window stayed empty.
- **Delete DB could do nothing and say nothing**, when two parts of the app had opened the database at the same moment.
- A saved key that could not be opened was lost at the next save. It is now kept.
- Screen readers hear the three lists as tables, with the row number, the sort order and what is selected. The tabs are one stop for the Tab key, and the arrow keys move between them.
- With the keyboard, the current row could hide under the table header or the bar at the bottom. When more rows loaded, the highlight could jump to another entry.
- Hidden buttons of the selection bar could get the focus.

### Removed from the code
- The web server in `server/`, which nothing used, and the packages it needed.

### Security
- Updated `js-yaml` to 4.3.3. A release now stops when a part of the app has a known serious problem.

## [0.11.1] - 2026-12-27

### Changed
- **Partial lists say so.** PulseMCP, Skills Directory, AgentSkills.to, Kaggle, TensorFlow Hub and Replicate hold more entries than the app reads in one sync. The sync message now says that these lists are not, or may not be, complete. Azure AI Foundry, Qualcomm AI Hub and Apple Core ML say so too if they ever pass their limit.

### Fixed
- Computer vision models from Kaggle, TensorFlow Hub, PyTorch Hub and the ONNX Model Zoo had an old "Vision" label that no filter offers. They are now under VLM, like the vision models from other sources. A sync corrects the ones you already have, but not a domain you set by hand.
- Image generators from Kaggle, such as BigGAN, and style transfer models from the ONNX Model Zoo were filed as vision models.
- Agents are not asked for the context window of a computer vision model, which has none.
- Two prompts from Awesome ChatGPT Prompts could get the same id, so one of them was lost.
- One entry with an unexpected format made the whole PulseMCP, Skills Directory, AgentSkills.to, Kaggle, TensorFlow Hub or Azure AI Foundry sync fail. The app now leaves that entry out and tells you.
- Kaggle, Replicate, Azure AI Foundry, Skills Directory and AgentSkills.to keep the pages they already read when a later page has an unexpected format.
- Azure AI Foundry stopped reading at a page with no new models, which could cut the list short.
- Placeholders such as `<GITHUB_TOKEN>` and `<owner/repo>` disappeared from the descriptions of Cloudflare and Microsoft MCP servers.
- The safety check held many ordinary models for review because of words such as "open" (OpenAI, OpenMed), "tiny", "paddle" (PaddleOCR), "amazon" and "seed". These words now count only next to another listed term. In a test with 14,036 models, the number held went from 2,648 to 1,437. Names with "uncensored", "nsfw" or "decensored" are still held. Civitai models are checked as strictly as before.

### Security
- Updated `semver`, which the app updater and the build tools use, to 7.8.6. Older versions could become very slow on a specially made version number (ReDoS).

## [0.11.0] - 2026-12-27

### Added
- **Ask before AI is used in a sync.** AI discovery and the AI safety check each have their own switch in Settings > API Config, and both are off until you turn them on. The safety check looks at new models only, and shows how many models and requests it needs before it starts.
- **Your own AI servers.** A custom provider, or Ollama on another port or computer, now works in the desktop app. The first time, a system prompt asks you to allow that exact address. Settings > API Config lists the approved addresses, and you can remove them there.
- **Custom headers for your own AI servers.** The desktop app now sends the headers you enter for a custom provider, but only to an address you approved. The form names the headers it cannot send, such as Host or Cookie.
- **Cancel a sync.** The header has a Cancel button while a sync runs. Models that were already added stay.
- **The export dialog is back**, with filters and CSV, TSV, YAML, XML and Markdown next to JSON. A full export holds models, MCP servers and skills in one file.
- **Import can restore a full export.** Models, MCP servers and skills come back as they were. Drag and drop works, and an import that finds nothing says why.
- **Delete MCP servers and skills**, with undo. A deleted entry does not come back with the next sync.
- **"Needs a key" badge** on sources that a sync skips until you add their API key, with a link to the right setting.
- **24 new sources, and no more "coming soon".** Models: Kaggle, TensorFlow Hub, Qualcomm AI Hub, Apple Core ML, PyTorch Hub, Azure AI Foundry, Replicate (needs a token) and AWS Bedrock (needs a key). MCP servers: PulseMCP, Docker MCP Catalog, Docker Hub, Cloudflare, Microsoft and Apify. Skills: Hugging Face Skills, Skills Directory, AgentSkills.to, Cursor Rules Awesome, Awesome ChatGPT Prompts and Aider Conventions.
- **Leaderboard scores.** LMArena, Open LLM Leaderboard, LiveBench and MTEB add their scores to models you already have. They never add a model.
- Sort by price on the Models tab.
- **More decision models.** A sync also asks Hugging Face for its 1,000 most downloaded decision models. Few of them reach the main list.
- **Every source is shown.** Each row on the Models tab names its sources, and the detail panel links each source to the model's page there.
- A sync, a validation or a restore asks first when no backup could be saved.
- Bulk delete says how many of the selected rows a filter hides, and offers to delete only the rows you can see.
- Settings can delete a custom AI provider or a saved key, and can save a key without checking it.

### Changed
- **AI validation fills blanks only.** It never replaces a value you already have, keeps your hand edits, images, links and prices, and takes a snapshot first. The result shows how many records changed and how many got no usable answer. Ollama counts as a provider, so no key is needed.
- **AI providers.** The lists of models and prices are up to date. When a provider has retired your saved model, the app tells you and names the one it uses instead. Long answers get more time, and Cancel stops them.
- **Artificial Analysis** uses the provider's new API and needs a free key. Without one, a sync skips it.
- **Civitai** uses the public API and needs no key. Civitai is not available in some countries, and the sync says so there.
- **OpenRouter** lists free, batch and TEE versions of a model as extra models. The app now keeps one row for each model and shows those versions as extra prices. An offer that OpenRouter withdraws goes away with the next sync. A full sync folds the rows that are already stored.
- **Artificial Analysis** lists a model once for each reasoning setting. The app keeps one row for each model, with its best scores.
- **Hugging Face** pages through the whole list (up to 10,000 models) and includes the last update date. **OpenRouter** includes models with other outputs than text. **Ollama Library** has context size and parameters. **PyPI** reads the next part of its list at each sync.
- **The official MCP registry list is partial.** The app reads the latest version of up to 10,000 servers and says that the list is not complete.
- **Unknown licences say "Unknown"** in the detail panel, filters, exports and agent results, not a yes or a no. Stored records are corrected at the next start.
- **Prices** show the unit they are sold in, a new price replaces the old one from the same source, and a price that looks unusual is marked.
- All tables share one column layout, one date format, and a dash for a number that is not known.
- A second launch brings the open window to the front.
- On macOS, an update opens the download page. An update check that fails in the background, for example offline, stays quiet.
- Dropdowns, dialogs and checkboxes work better with the keyboard and with screen readers. Delete dialogs start on Cancel.
- The installer leaves out packages the app does not use.
- Releases: type check, lint and unit tests must pass before anything is built. The end-to-end tests now run on every pull request.
- **Translations.** About 400 texts that were only in English are now in all ten languages: tables, toasts, the update banner, filters, setup details, error messages and the new settings. Counts use the correct plural forms. The Arabic layout mirrors spacing and positions. A test keeps the ten files level with each other and with the code.

### Fixed
- Models you deleted, and models the safety filter blocked, came back with the next sync. "Deny" in the flagged list now removes the model. A flag you set by hand stays.
- One model from OpenRouter, Hugging Face and Artificial Analysis often stayed in separate rows with one source each. OpenRouter names the exact Hugging Face repository, and the app now uses it. Run a full sync once to join rows that are already stored.
- Decision models from Hugging Face were filed as language or vision models.
- Skills that are listed in one shared file, such as the Goose extensions, could be merged into one row.
- Different models from Anthropic, Cohere and Mistral were merged into one row, and so were different MCP servers from one repository.
- Failed sources looked like a success. The sync summary now names each source that failed or returned only part of its list, and why.
- Importing the app's own JSON export changed licences, hosting and domains. Excel files, pasted CSV and accents from a URL import are read correctly.
- Imported licences with a name such as "Limited use" or "Tencent License" got the wrong licence type.
- Google and Cohere requests went to the wrong address, and new Claude models refused the request.
- AI discovery could add records with no name or source.
- Very low prices were shown far too high. Download counts grew with each sync or did not change. "Unreleased" stayed after a release. Tab counts did not match the rows.
- Copy buttons did nothing in the desktop app.
- The setup wizard no longer overwrites saved keys, and remembers that you skipped it.
- Deleting a provider or clearing a key now removes it from storage. A failed key check keeps what you typed.
- The detail panel showed old data after a change, and could show the images of another model.
- A model with an invalid date could close the app. A dialog that fails now shows a message, and the app stays open.
- "Clear app data" asks before it deletes anything, and both "Delete database" buttons delete the same data.
- Escape closes the top dialog, then the detail panel. Shortcuts stay quiet while you type or a dialog is open, and `?` can be typed again.
- Tag fields keep commas and spaces while you type.
- The update prompt disappeared after you opened Settings > System.
- A failed save is now shown for models, MCP servers, skills and settings.
- The app no longer redraws every second while it is idle.
- Agent Access: a change you removed in the review stays removed. An agent config file that cannot be read is left alone when you connect that agent.

### Removed
- 35 "coming soon" entries for sources that cannot be read, for example because they have no public API or have closed. `docs/ROADMAP.md` gives the reason for each.
- Three Civitai example models with made-up numbers. They are also deleted from your database.
- Settings that did nothing (auto-expand sections, strict filtering, the batch size in Settings) and the checkboxes on the MCP and Skills tabs.
- Shortcuts in the help that never worked.
- The mention of a Linux `.deb` package, which was never built. The Linux download is an AppImage.
- Unused code: the enrichment module, old source stubs, unused exports and about 190 unused texts.

### Security
- An update that fails its signature check is deleted, and the app warns you not to install that version by hand.
- The desktop app sends AI requests only to known providers and to addresses you approved in a system prompt.
- Custom headers never go to another address, and their values are removed from the error messages of a server. The values are saved encrypted, like API keys.
- Only the app's own page can write to the clipboard.
- Agent Access and settings files are written in one step, so a crash cannot leave half a file.
- Dependency updates clear the critical `npm audit` finding, which was in a development tool.

## [0.10.0] - 2026-12-14

### Added
- **Agent Access (MCP).** Settings > Agent Access turns on a local MCP server, so agents such as Claude Code or Cursor can search models, MCP servers and skills, list models with missing fields, and fill those fields or add new models. Off by default. Localhost only, bearer token, browser requests refused. Writes use the sync merge (hand edits kept, evidence URL recorded) and a History snapshot is taken before an agent's first change.
- **One-click agent connect.** Agent Access finds Claude Code, Claude Desktop, Codex, Cursor, Windsurf, VS Code, Kiro, LM Studio, Gemini CLI and Hermes Agent on this computer and adds the server to their MCP config with one click. Config files with comments are left alone; the first write keeps a backup.
- **Sign in with one click (OAuth).** An MCP client given only the URL can sign in: the app shows an Allow / Deny prompt and the client gets its own token. Loopback or app-scheme callbacks only, PKCE required, tokens stored as hashes, revocable in Settings.
- **Agents can enrich MCP servers and skills.** New tools `enrich_mcp_server`, `add_mcp_server` and `enrich_skill` follow the same rules as models: zod-checked input, evidence URL required, hand edits kept, source credited `mcp-agent`.
- **Validation by agents.** `get_validation_queue` ranks records worth checking (gaps, inconsistent licences, future dates, flags, never or long ago validated) and says what to check. `submit_validation` records confirmed, corrected or flagged. Corrections go through the enrich path; flags wait in the agent review pop-up. Each record keeps its last-validated date.
- **Trust settings.** Agent Access can apply agent edits directly or queue them for your review, with a review list showing who proposed each change, before and after values, and the evidence. Each connection (the static token and every signed-in app) can be read-only; the sign-in prompt offers "Allow read-only".
- **Richer agent output.** Every tool declares an `outputSchema` that its structured result matches. Results link records as resources (`aimodeldb://model/<id>` and others), and records can be listed and read as MCP resources. Three prompts: `enrich-gaps`, `validate-licences`, `compare-models`. A new `compare_models` tool. Output settings choose JSON or Markdown text, compact or full rows, and which model fields to include.
- **MCP Apps views.** Clients that support the MCP Apps extension show a model card, a comparison table and a validation review with Confirm and Flag buttons. Other clients get the same results as text.
- **Agent review pop-up.** When an agent edit or flag arrives, the app opens a review pop-up with the before and after values, the evidence, and Approve and Reject (Keep and Remove for a flag). Settings > Agent Access opens it again. Agent flags on models no longer join the sync's flagged-models list; they live in the pop-up with every other agent change.
- **Approve in chat.** Each agent write shows a review card in clients that support MCP Apps. A new access level, "Read-write, can approve in chat", lets that card approve or reject the change through the app-only `review_change` tool. Off by default, set per connection; other connections see the card read only.

### Fixed
- Merging models no longer lowercases link URLs. Case-sensitive links (Hugging Face and GitHub file paths) stayed broken after a sync.

## [0.9.0] - 2026-12-10

### Added
- **The web version is now an offline app.** The GitHub Pages build makes no API connections: its Content Security Policy allows same-origin requests only, and the app refuses any other request before it is sent. Sync, validation, data source and API key settings, the setup wizard and import from URL are hidden there. Import from a file, export, browsing, themes and language work as before. A notice links to the desktop download. The desktop app and local development are unchanged.
- **Decision domain.** A new category for models whose output is a decision, action or prediction, not content: reinforcement learning and robot policies, tabular and time-series predictors, recommenders, and guard / moderation classifiers.
- **Multimodal domain.** General-purpose models that also take images, audio or video (GPT-4o, Claude, Gemini) now have their own category.
- **12 data sources moved from "planned" to live.** Models: Google Gemini API and Cohere (both use the key already in Settings > API Config), NVIDIA NIM catalog and ONNX Model Zoo (no key). MCP: Smithery, crates.io, Awesome MCP Lists, MCP Reference Servers. Skills: Awesome CursorRules, Cline Rules, System Prompt Repos, Goose Extensions.
- **Full sync and fill gaps** (Validate dialog). Re-pulls every enabled source in full, ignoring incremental sync, merges the same model across sources, fills blank fields, and collapses duplicates already stored. Needs no AI provider.
- The detail panel now lists every source that reported a model.
- **Security: updates are verified before they install.** The release workflow signs each installer with an Ed25519 update key and uploads `<installer>.sig`. The app checks that signature against a public key built into it, and refuses the update if the check fails. Install on quit is off until the check passes. Before this, an update was trusted on `latest.yml` alone, which anyone able to edit a release could replace. A build with no key set refuses all updates.
- **Build provenance attestations.** Each installer can be checked with `gh attestation verify <file> --repo Jeremy8776/AIModelDB`. See `SECURITY.md`.
- Neither change removes the Windows SmartScreen warning. That needs a real code signing certificate.
- **Security: Settings > Security now warns when API keys are not encrypted** (web version, or a desktop system with no key store). It used to say "API Keys Secured" in every case.
- Security: the built app's Content Security Policy no longer allows every `localhost` port, only Ollama's.
- Security: window minimise, maximise and close requests are accepted from the app's own page only.
- The Windows installer is no longer signed with the self-signed certificate. It gave no trust, and its file had once been committed to the repository.
- Maintainer setup before the next release (see `SECURITY.md`): generate the key with `scripts/update-keygen.js`, add the `UPDATE_SIGNING_KEY` secret, paste the public key into `electron/update-verify.js`, turn on immutable releases and a `v*` tag ruleset. The release workflow fails until the key is set.

- **Accessibility.** Every modal is now announced as a dialog, takes its name from its heading, keeps Tab inside, and returns focus when it closes. Icon-only buttons and the filter checkboxes have names for screen readers. Gallery images open from the keyboard.
- **Arabic renders right to left.** The page language and direction now follow the chosen language.
- **Translations.** The 111 strings that were English-only are translated in all nine other languages.
- Translations: the image right-click menu, the delete-database dialog, the local AI onboarding step and the empty-database screens are now translated in all ten languages.
- **Descriptions from several sources.** When two sources describe the same model, the fuller text is kept. A generated one-line description no longer replaces a better one.
- Security: the optional local server forwards a credential header only to the provider that expects it, and does not follow redirects on routes that carry `x-api-key`.
- Security: translation requests go through the app's guarded fetch, pinned to `translate.google.com`, with a timeout and a size cap. The `@vitalets/google-translate-api` dependency is removed.
- Tooling: type checking now covers test files, `e2e` and the config files. Lint now covers `electron`, `server`, `scripts` and `e2e`.
### Fixed
- **Multimodal models were labelled VLM.** Any model with image input was filed under VLM. VLM is now only for dedicated vision-language models (LLaVA, Pixtral, Qwen-VL). One shared classifier decides the domain for every source, and exact task tags win over keyword guesses.
- **Stored labels never updated.** A merge always kept the stored domain, so a re-sync could not correct it. The more specific label now wins inside the LLM / VLM / Multimodal family (unless you edited the domain by hand), and the three count as one family when matching duplicates across sources.
- **A model from two sources lost data or showed one source.** While a sync was running, a newer source's record overwrote the stored one field by field, blanks included, so pricing, descriptions and context windows could be wiped. All merging now goes through one path: every source is credited, blanks are filled from whichever source has the value, and a known value is never replaced by an empty one.
- **OpenRouter models never matched other sources** because OpenRouter names them "Anthropic: Claude Sonnet 4". The vendor prefix is now ignored when matching.
- A hosting provider's generic "commercial API" licence no longer replaces a real licence (for example Apache-2.0 from Hugging Face).
- **Security: a package could take over another MCP server's record.** crates.io, PyPI and npm let a publisher declare any repository URL. Such a record now joins a curated one only when the curated record names the same package, and then it may fill blanks but not replace values. PyPI and crates records keep their own id.
- **Security: a hub upload could merge into another vendor's model by name** and change its licence and hosting flags. When either record comes from Hugging Face, Civitai or GitHub, the vendors must match.
- **Security: the installed app no longer honours `NODE_ENV=development`.** With that variable set, it loaded `http://localhost:5173` and gave that page key decryption and the proxy.
- **Security: CSV and TSV exports neutralise spreadsheet formulas** in text that came from third-party sources.
- **Security: the optional local server compared origins by prefix**, so `http://localhost:5173.evil.example` passed. It now compares the parsed origin exactly.
- Security: the translate bridge accepts only a plain language code and at most 5,000 characters.
- A model id containing "inkling" was filed under Video Gen (it matched "kling").

## [0.8.0] - 2026-10-14

### Fixed
- **Startup black screen.** The window now stays hidden until React has mounted (with a 6 s safety timeout) instead of showing on a fixed timer. The main bundle dropped from 1.69 MB to about 0.87 MB: `xlsx`, the nine non-English locales and all modals now load on demand. Web fonts no longer block first paint.
- **DeepSeek, Cohere, Gemini and local Ollama failed in the desktop app** because their hosts were not on the proxy allowlist (Ollama is now allowed on `127.0.0.1`/`localhost` port 11434 only).
- **API keys were silently erased** when the OS keystore was unavailable, or when a legacy plaintext key was loaded. Keys are now kept, and a save during startup can no longer overwrite them.
- A failed database save now shows an error toast, and a pending save is flushed when the window closes.
- Untrusted `href` values (imported model and license URLs) are dropped unless http(s).

- **Incremental sync.** Each source now remembers when it last finished a successful pull and only fetches what changed since then, newest first. CivitasBay (RSS, newest first) stops at the first page older than the last sync, Ollama Library fetches detail pages only for models updated since (its listing says "Updated N days ago"), and the official MCP registry uses its `updated_since` filter. Cursors are per source, so a source that failed or was off catches up next time instead of being skipped. A full refresh runs automatically every 14 days (to refresh download counts and edits), on the first sync of a source, and whenever "Incremental sync" is switched off in Settings > Data Sources. Measured in Electron against the real network: a full Sync All (models, MCP and skills) took 177 s, the next one 9 s. HuggingFace and the other single-request sources are unchanged (HuggingFace is the top 10,000 by downloads; "newest first" there would be thousands of empty repos a day).
- **"Not synced yet" after every restart.** The last-sync time shown in the header was never saved. It is now stored with the database and restored at launch.
- **Sync lag.** Merging fetched models, MCP servers and skills was quadratic (every incoming record scanned the whole list); it now uses hash lookups, with tests checking the results match the old behaviour. The NSFW scan compiled a regex per keyword per model (about 8 s for 20,000 models) and now takes about 0.1 s. MCP and Skills pages are merged in batches and saved once per burst, the model merge no longer round-trips through a web worker (removed), and model saves write only the records that changed.
- **A real sync froze the UI for 8 to 22 seconds** (measured in Electron with 28,000 models). Two always-mounted dialogs were recomputing on every update: the validation dialog built a CSV of the whole database on every render, and the flagged-models dialog rendered thousands of heavy cards after a sync. The validation dialog now does no work while closed, and flagged models are shown 40 at a time with a "Show more" button. A full sync now blocks the UI for about 0.25 s in total, longest single stall 130 ms.
- **Startup:** the NSFW rescan now runs in 8 ms slices instead of one long task (blocked time at startup went from 230 ms to about 55 ms with 20,000 models). The HTML parser (cheerio, 215 KB) loads only when a scraping source runs, taking the main bundle from 884 KB to 599 KB.
- **Sync history** no longer clones the whole database in one go. Snapshots are stored in their own database in chunks, the history screen reads only metadata, size is estimated instead of stringifying every model, and existing snapshots are migrated on first launch.
- **A stalled server could hang "Sync All" forever.** Requests from the desktop app now time out after 45 s (including reading the body).
- `npm run perf` (scripts/perf-probe.mjs) seeds a throwaway profile and measures startup and sync responsiveness in Electron, with an optional CPU profile.
- **MCP and Skills lists vanished after a large sync.** They were stored in localStorage (about 5 MB limit), which a full registry crawl exceeds. They now live in IndexedDB, and the old copy is migrated on first launch. Startup no longer re-validates every stored server.
- **Glama failed with "Request failed: 401".** Glama's API requires a free API key; add one in Settings > Data Sources. Without a key the source is skipped instead of erroring on every sync.
- Sync error banners on the MCP and Skills tabs now say what went wrong and what to do (with Retry and Dismiss), and the empty-state prompt shows under an error.
- Console webhook probe no longer treats a static host's index.html as a webhook server.

### Security
- Private-address guard rewritten: IPv6 literals, IPv4-mapped/NAT64/6to4 forms, `0.0.0.0`, CGNAT and trailing-dot names were previously not blocked.
- All main-process fetches revalidate every redirect hop, drop credentials on cross-origin hops and cap response size. Import URLs also have DNS results checked.
- Privileged IPC refuses callers that are not the app's own page; in-window navigation is limited to the app page; browser permission requests are denied.
- Updated Electron 39 to 44, replaced `xlsx` 0.18 with SheetJS 0.20.3, and cleared all production `npm audit` findings (server-only packages moved to devDependencies; `electron-squirrel-startup` removed).
- Optional Node server: binds to 127.0.0.1 by default, webhook signatures are required and timing-safe when a secret is set, client IP no longer trusts `X-Forwarded-For`, and the placeholder `/search` endpoint is removed. Server tests now run in `npm test`.

### Internal
- Removed nine unused modules (about 1,700 lines). CI uses Node 22, adds a production dependency audit, and the Pages deploy runs tests first.

---

## [0.6.1] - 2026-06-04

### Added
- **Entity tab infrastructure** — top-level tabs for Models / MCP Servers / Skills. Each tab is a self-contained workspace with its own filters, table, detail panel, and sync flow (Models is the only one wired in this release; MCP and Skills land in v0.7.0 and v0.8.0).
- **`MCPServer` type** mirroring the official MCP Registry `server.json` schema (registry.modelcontextprotocol.io). Includes canonical fields: packages (npm/pypi/oci/nuget), remotes (stdio/sse/streamable-http/websocket), capabilities, separate verification flags (namespace/image/directory).
- **`Skill` type** based on the AgentSkills spec (agentskills.io, Dec 2025) and Anthropic's claude-plugins-official `marketplace.json`. Covers skills, plugins, rules, prompts, recipes, and apps with explicit `redistributable` field to track source-available content.
- **`EntityTypeContext`** persists the active tab to localStorage so users return where they left off.

### Internal
- Type-contract tests for `EntityType`, `MCPServer`, and `Skill` (9 new tests). All 238 tests pass.
- Empty-state stub views for MCP and Skills tabs with attribution to upcoming sync sources.

### Polish (carried from 0.6.0 post-release)
- All 9 non-English locales now have **exact key parity** with `en.json` (zero missing, zero extras). Removed 25 orphan keys per locale; 31 from ru.json.
- Lint warnings down from 47 → 25 — added intentional `/* swallow */` comments to 13 deliberate empty-catch blocks across consoleService, format, useModelPersistence, ImportModal, TerminalConsole, and github-utils.
- README updated with two new feature cards (edit-protection in sync, CJK auto-translation).

---

## [0.6.0] - 2026-06-04

### Added
- **User-Edit Protection in Sync**: Manual edits in the model editor are now preserved when syncing fresh data from upstream sources.
  - New `Model.editedFields` array tracks which top-level fields the user manually modified. Listed fields are bypassed during merge.
  - `ModelEditor` records every field the user touches and unions it into `editedFields` on save. Nested paths like `license.name` protect the whole `license` object.
  - Existing models without `editedFields` continue to merge under the new V3 strategy (no migration required).
- **CI Lint + Unit Test gates**: `npm run lint` and `npm test` now run on every push/PR alongside the existing TypeScript and build checks.

### Changed
- **Merge Strategy (V3)**: Rewrote `mergeRecords` to favor fresh incoming data instead of the previous "earliest release date wins" heuristic.
  - Dynamic fields (`parameters`, `context_window`, `description`, `license`, etc.) now take the incoming value unless protected by `editedFields`.
  - Identity fields (`id`, `name`, `provider`) still anchor to the existing record.
  - Descriptions now prefer non-CJK over CJK regardless of direction — surfaces English content to users when both languages are available.
- **`performMergeBatch` counter**: Simplified — any matched record counts as `updated`. The previous gate required both `description` and `parameters` to be filled post-merge, silently undercounting real updates.

### Fixed
- **Pricing accumulation in merge**: `mergeRecords` now actually merges `pricing[]` from both records (with composite-key dedupe). Previous code silently dropped incoming pricing entries.
- **Seven failing unit tests**: All format normalization and merge-logic test failures resolved. Test suite now 229/229 passing.

### Internal
- Untracked `lint-results.json`, `sync-lint.json`, `tsconfig.tsbuildinfo` (now gitignored).
- Renamed `eslint.config.js` → `eslint.config.mjs` to silence Node's `MODULE_TYPELESS_PACKAGE_JSON` reparse warning on every lint run.
- **CJK translation gating removed** — `TranslationService` no longer requires `apiConfig` to run. The translator switched off LLM fallback months ago and now relies on Google Translate via Electron IPC (no API key needed), but the gate was never removed, silently skipping translation for users without LLM configs. Translation now runs unconditionally during sync.
- **i18n key coverage** — added the 11 keys present in `en.json` but missing from non-English locale files (`simpleValidation.missingFields.*`, `onboarding.discovery.*`, `comparison.capabilities.*`). Reused existing orphan translations where available (e.g. `simpleValidation.missingParams` → `simpleValidation.missingFields.parameters`); seeded the rest with English fallback values for manual translation later.

---

## [0.5.1] - 2026-02-08

### Fixed
- **Critical Persistence Bug**: Fixed issue where synced models would not persist after closing and reopening the app.
  - Fixed race condition in `useModelMerge` where the Web Worker was being recreated on every model change due to callback dependencies, causing save operations to silently fail.
  - Improved IndexedDB `saveModels` to use `put()` instead of `add()` and properly track write errors.
  - Added save-on-unmount behavior to ensure pending debounced saves complete when the app closes.
  - Added `beforeunload` safety handler with localStorage backup for critical data.

---

## [0.5.0] - 2026-02-07

### Fixed
- **Data Persistence**: Fixed critical issue where synced data or manual snapshots would revert on app restart if the app was closed too quickly after syncing.
  - Implemented immediate persistence (`saveModelsNow`) that bypasses the debounced save, ensuring data is written to IndexedDB before the app can close.
  - Merge operations (sync, import) now trigger immediate saves upon completion.
- **Snapshot Storage**: Migrated snapshot history from `localStorage` to `IndexedDB` for reliable persistence of larger datasets that exceeded localStorage limits.

### Changed
- **Database Schema**: Upgraded IndexedDB schema to version 2, adding a dedicated `history` store for snapshots.
- **UI Feedback**: The sync indicator now remains active while data is being written to the database, providing visual confirmation that it's safe to close the app.

---

## [0.4.9] - 2026-01-25

### Added
- **Global Ignore List**: Implemented `ignoredModels` setting to prevent deleted models from reappearing during subsequent syncs.

### Fixed
- **Undo Logic**: Fixed erratic behavior in the "Undo Delete" toast timer when other UI updates occurred.
- **UI Polish**: Resolved duplicate "Checking for updates..." status indicators appearing simultaneously in settings and global notifications.


### Fixed
- **Linux Build**: Fixed build failure on Linux environments caused by case-sensitivity mismatch in imports (`./ui` vs `./UI`).

---

## [0.4.6] - 2026-01-25

### Feature
- **Improved Sync Architecture**: Fixed a "stale state" bug that caused duplicate model counts during long-running syncs.
- **Hybrid Validation**: Added hybrid batch-mode GPT validation for faster processing of large databases.
- **Civitai Failover**: Improved robustness of Civitai scraping to handle region-locked scenarios (e.g., UK blocks) or API outages.

### Fixed
- **Web Workers**: Updated Content Security Policy (CSP) to allow Web Workers (`blob:`), enabling background processing tasks like duplicate detection.
- **Translation**: Fixed "missingKey" translation errors in the Onboarding Wizard.
- **Type Safety**: Resolved various TypeScript errors and lint warnings across the codebase.

---

## [0.4.5] - 2026-01-24

### Security
- **Electron Upgrade**: Major upgrade to Electron 35.7.5 (from v28.x) for enhanced security, performance, and modern Windows feature support.
- **Dependency Hardening**: Updated core dependencies (`qs`, `undici`, `lodash`) to patch high-severity vulnerabilities.

### Changed
- **Performance**: Optimized app launch time and memory usage with the new Electron runtime.

---

## [0.4.4] - 2026-01-23

### Added
- **SEO & AISEO Optimization**: Comprehensive search engine and AI search optimization:
  - Added `llms.txt` and `llms-full.txt` for AI assistant discovery (GPT, Claude, Perplexity, etc.)
  - Added `robots.txt` with AI crawler directives for GPTBot, Claude-Web, PerplexityBot
  - Added `sitemap.xml` for search engine indexing
  - Added `site.webmanifest` for PWA support and mobile SEO
  - Added `.well-known/ai-plugin.json` for AI assistant integration
  - Added `SECURITY.md` security policy for GitHub discoverability
  - Added `CONTRIBUTING.md` comprehensive contributing guide

### Changed
- **Enhanced Meta Tags**: Improved `index.html` with comprehensive SEO:
  - Added Twitter Cards (summary_large_image) for social sharing
  - Added JSON-LD structured data (SoftwareApplication schema)
  - Added canonical URL and robots directives
  - Enhanced Open Graph tags with image references
  - Improved meta description and keywords
  - Added multiple favicon sizes and manifest link

---

## [0.4.3] - 2026-01-17

### Changed
- **Build Cleanup**: Updated gitignore to exclude additional build artifacts.
- **Documentation**: Fixed inconsistent product naming in README.

### Fixed
- **i18n Warnings**: Fixed repeated "missing translation key" console warnings for license tooltips.

---

## [0.4.2] - 2026-01-17

### Changed
- **ESLint Migration**: Migrated from deprecated `.eslintrc.json` to ESLint v9 flat config format (`eslint.config.js`).
- **Release Workflow**: Fixed branding in GitHub release notes (removed stale "Pro" suffix).

### Fixed
- **React Hooks Violation**: Fixed `useMemo` being called after early return in `ValidationResultsModal`, violating React hooks rules.
- **Unsafe Finally**: Removed `return` statement from `finally` block in `useSyncOperations` which could override exception handling.
- **Regex Escapes**: Removed unnecessary escape characters in regex patterns (`nsfw.ts`, `sketch.ts`).

---

## [0.4.1] - 2026-01-16

### Changed
- **Architecture Refactor**: Extracted all business logic from `AIModelDB.tsx` into a new `useDashboardController` hook, reducing the main component from 620+ lines to ~320 lines of pure UI code.
- **Type Safety**: Replaced local `SyncSettings` interface in `useSyncOperations` with the canonical `Settings` type from `SettingsContext`, eliminating `as any` casts.
- **Types Formatting**: Reformatted `src/types/index.ts` with multi-line definitions and JSDoc comments for better readability and maintainability.
- **Code Organization**: Removed stale `useModelMergeStaged` export from hooks index that referenced a non-existent file.

---

## [0.4.0] - 2026-01-13

### Changed
- **Rebranding**: Renamed "AI Model DB Pro" to "AI Model DB" throughout the application.
  - Updated product name, window title, splash screen, and all metadata.
  - Renamed localStorage keys from `aiModelDBPro_*` to `aiModelDB_*` with automatic data migration.
  - Updated all installer/artifact names (Windows, macOS, Linux).
  - Cleaned up README download links and documentation.
- **Migration Utility**: Added one-time migration to preserve existing user data during the rebranding.

---

## [0.3.50] - 2026-01-09

### Added
- **NSFW Feedback**: When manually flagging a model as NSFW, a feedback form now appears to report missed keywords, helping to improve the filtering implementation.
- **Enhanced Filter List**: 400+ explicit keywords organized by category for comprehensive NSFW filtering.

### Changed
- **NSFW Balance**: Added safe patterns for general-purpose models (Stable Diffusion, FLUX, DALL-E, etc.) that CAN generate NSFW but aren't inherently NSFW. These are whitelisted to prevent false positives while keeping the comprehensive keyword list.

### Fixed
- **CivitasBay Filtering**: Refined NSFW filtering logic with deep content analysis instead of blanket blocking.
- **Table UI**: Fixed selection column alignment, removed floating action buttons.
- **UX**: Added row highlighting for the actively selected model when the details panel is open.
- **Detail Panel**: Moved Favorite and Flag actions to the detail panel header with click feedback animation.
- **Favorite Button**: Fixed stale model reference causing favorite status not to update.

---

## [0.3.48] - 2026-01-08

### Fixed
- **NSFW Filtering**: Strengthened filtering for CivitasBay and Civitai sources. When simple filtering is enabled, content from these sources is now blocked by default due to high risk, unless explicitly whitelist-matched (e.g. BERT/GPT models). This ensures "open flood gates" when off, but "strict compliance" when on.

---

## [0.3.47] - 2026-01-08

### Fixed
- **Splash Screen Version**: The loading screen now dynamically displays the correct application version.

---

## [0.3.46] - 2026-01-08

### Fixed
- **Settings Persistence**: "Delete Database" now preserves API Keys and user settings (including NSFW preferences) instead of wiping them.
- **Wizard Auto-fill**: The setup wizard now intelligently pre-fills stored API keys if they exist.
- **NSFW Sync**: Fixed issue where NSFW settings were lost during database reset.

---

## [0.3.45] - 2026-01-08

### Fixed
- **Broken Image Filtering**: Gallery images that fail to load are now automatically hidden from view.
- **Lightbox Video Support**: Added video playback support to the full-screen lightbox and thumbnails.
- **HuggingFace Images**: Added fallback to parse `README.md` for images when no image files are present in the repository.

---

## [0.3.44] - 2026-01-08

### Added
- **Gallery Video Support**: Added full support for video previews (`.mp4`, `.webm`, `.mov`) in the model gallery with autoplay and looping.
- **HuggingFace Support**: Improved image detection to recursively search subdirectories and identifying images in `assets/` folders.

### Fixed
- **CivitasBay Images**: Completely rewrote the fetcher to use the internal JSON API, resolving empty image issues caused by client-side rendering.
- **Image Proxy**: Implemented a dedicated Electron image proxy to bypass CORS and Referer restrictions for `imagecache.civitai.com` and `huggingface.co`.
- **NSFW Content**: CivitasBay fetcher now correctly identifies and includes all media types (images and videos) regardless of NSFW flags.
- **Production Fetching**: Fixed CORS issues by routing API requests through Electron main process.

---

## [0.3.30] - 2026-01-02

### Changed
- **UI**: Models flagged as "unreleased" or "future-release" now display "Unreleased" in the "Released" column instead of a future date, effectively hiding the speculative date from the main view.

---

## [0.3.29] - 2026-01-02

### Changed
- **NSFW Filtering Logic**: Now strictly respects the "Enable AI NSFW Filtering" setting. If enabled, basic Regex filtering is mandatory and LLM inspection is optional/confirmable. If disabled, no filtering occurs.
- **Optimization**: Removed redundant NSFW checks during fetching to prevent double-popups slightly faster syncing.
- **Translation**: Removed LLM translation fallback completely. Translation is now exclusively Google Translate (fast) or Original Name (fallback).

---

## [0.3.28] - 2026-01-02

### Fixed
- **Production Translation**: Fixed issue where Google Translate would fail in the production app (falling back to slow LLM) by properly unpacking the translation library from the application archive.

---

## [0.3.27] - 2026-01-02

### Added
- **Future Date Detection**: Models with release dates in the future (from Artificial Analysis or other sources) are now automatically tagged as `unreleased`, `leaked`, and `speculative` to clearly distinguish them from official releases.

---

## [0.3.26] - 2026-01-02

### Fixed
- **Windows Download Link**: Fixed the Windows installer artifact name to match the static download link in the README (was generating versioned filenames).

---

## [0.3.25] - 2026-01-02

### Changed
- **Auto-Update**: Enabled automatic downloading of updates by default to prevent getting stuck if the UI becomes unresponsive.

---

## [0.3.24] - 2026-01-02

### Fixed
- **Translation Crash**: Moved Google Translate logic to the Main process (backend) to resolve browser compatibility issues and potential crashes.

---

## [0.3.23] - 2026-01-02

### Fixed
- **HTML Structure**: Fixed invalid HTML validation error caused by misplaced polyfill script.

---

## [0.3.22] - 2026-01-02

### Fixed
- **Startup Crash**: Fixed "global is not defined" error caused by the new translation library functionality running in the browser environment.

---

## [0.3.21] - 2026-01-02

### Added
- **Fast Translation**: Integrated Google Translate API as the primary translation method for CJK content. This significantly speeds up syncing (processing ~25 models/sec vs LLM's ~25 models/30sec) while maintaining high accuracy. Falls back to LLM if rate-limited.

---

## [0.3.20] - 2026-01-02

### Changed
- **Translation Fallback**: Adjusted fallback behavior to preserve original model names when translation fails, preventing loss of meaning (e.g., keeping "高清.safetensors" instead of reducing it to just "safetensors").

---

## [0.3.19] - 2026-01-02

### Fixed
- **LLM Check Skip**: Fixed issue where CivitasBay sync would run LLM NSFW checks without offering the user the option to skip.

---

## [0.3.18] - 2026-01-02

### Improved
- **Dynamic Status Indicator**: CivitasBay now reports real-time progress to the toolbar status indicator (e.g., "CivitasBay: Fetching page 5...", "CivitasBay: Found 50 items on page 5"). Previously only visible in console.

---

## [0.3.17] - 2026-01-02

### Improved
- **Translation Fallback Logging**: Now logs the specific reason for fallback (e.g., "No LLM provider configured", "LLM returned invalid JSON", or "API error: [message]") instead of generic message.

---

## [0.3.16] - 2026-01-02

### Fixed
- **Translation Console Spam**: Reduced translation fallback warnings from per-batch logging to a single summary at the end (e.g., "Used ASCII/context fallback for 12/12 batches").

---

## [0.3.15] - 2026-01-02

### Fixed
- **Wizard Phantom Checkmark**: Fixed the "LLM Discovery" toggle appearing as an unlabeled checkmark in the wizard confirmation step.

### Changed
- **Installer Auto-Launch**: App now automatically launches after install/update, removing the manual "Finish" step.

---

## [0.3.14] - 2026-01-02

### Changed
- **Installer**: Updates now silently uninstall previous versions without prompting. This provides a smoother, more seamless update experience.

---

## [0.3.13] - 2026-01-02

### Fixed
- **Splash Screen Logo**: Fixed SVG logo not being centered on the loading splash screen.

---

## [0.3.12] - 2026-01-02

### Removed
- **Sync ETA Display**: Removed the inaccurate ETA timer from the sync progress indicator. The ETA calculation couldn't account for variable-time operations like CivitBay scraping which take different amounts of time in dev vs production.

---

## [0.3.11] - 2026-01-02

### Fixed
- **Ollama Provider Config**: Added missing `ollama` configuration to `DEFAULT_API_DIR`, resolving TypeScript errors when using local Ollama models.
- **Gitignore Cleanup**: Removed duplicate `release/` entry and added `errors.txt` to ignored files.

### Changed
- **Production Readiness**: Verified all TypeScript compilation, unit tests (74 passing), and build integrity for GitHub release.

---

## [0.3.10] - 2025-12-23

### Fixed
- **API BaseUrl Consistency**: Fixed all API configuration files to use consistent baseUrls with proper `/v1` or `/v1beta` paths:
    - Anthropic: `https://api.anthropic.com/v1`
    - DeepSeek: `https://api.deepseek.com/v1`
    - Cohere: `https://api.cohere.com/v1`
    - Google: `https://generativelanguage.googleapis.com/v1beta`
- **Model Dropdown Styling**: Replaced native HTML `<datalist>` with ThemedSelect component for dark theme compliance.
- **Dropdown Hover Legibility**: Fixed hover state text color to white for better legibility on accent background.
- **EmptyState Card Gradients**: Removed gradients from welcome cards for Default theme consistency (pure black).

### Added
- **Debug Logging**: Added detailed logging to proxy-request handler for API troubleshooting.

---

## [0.3.9] - 2025-12-23

### Fixed
- **API Endpoints Verified**: Thoroughly verified all LLM provider API endpoints against official documentation:
    - **Anthropic**: Now uses actual `/v1/models` endpoint with proper `x-api-key` and `anthropic-version` headers.
    - **Cohere**: Fixed domain from `api.cohere.ai` to `api.cohere.com`; Updated chat endpoint to V2 API (`/v2/chat`).
    - **Google Gemini**: Fixed auth header from `Authorization: Bearer` to `x-goog-api-key`.
    - **Perplexity**: Updated to current Sonar models (sonar-pro, sonar, sonar-reasoning-pro, sonar-deep-research); Returns hardcoded list as no `/models` API exists.
    - **OpenAI, DeepSeek, OpenRouter**: Confirmed correct - no changes needed.

### Added
- **Manual NSFW Flagging**: New feature to manually flag models as NSFW content:
    - Added `isNSFWFlagged` field to Model type.
    - Flag button appears on model row hover (red flag icon).
    - "Hide Flagged" filter in FiltersSidebar (enabled by default).
    - Flagged models persist and are hidden from view unless filter is disabled.

---

## [0.3.8] - 2025-12-22

### Fixed
- **GitHub Actions Build**: Removed `electron-icon-builder` dependency that was causing build failures due to deprecated `phantomjs-prebuilt` package.

---

## [0.3.7] - 2025-12-21

### Fixed
- **System Tab Crash**: Resolved a critical error causing the app to crash when clicking the "System" tab.
    - Added safety checks for `electronAPI` availability to prevent runtime errors.
    - Disabled webhook polling on non-network protocols (e.g., `file://`) to prevent `net::ERR_FILE_NOT_FOUND` on production builds.
- **Stability**: Hardened `isElectron` detection utility.

## [0.3.6] - 2025-12-21

### Fixed
- **Build**: Fixed syntax error in `package.json` that caused v0.3.5 build to fail.

## [0.3.5] - 2025-12-21

### Fixed
- **App Update Check**: Fixed application not checking for updates on launch.
- **Build Configuration**: Configured static artifact names for better persistent download links.
- **Documentation**: Updated README with permanent latest download links and fixed license badge.

## [0.3.4] - 2025-12-21

### Fixed
- **Toolbar Button Legibility**: Fixed Export, Delete DB, and Validate buttons to be legible across all themes (Sketch, Retro Terminal, Default).
- **Header Button Heights**: Normalized header action button heights to be consistent across all themes.
- **Console Button Styling**: Added proper padding and hover effects to Console toggle button.
- **SVG Icon Transitions**: Fixed SVG icons transitioning slower than other elements on un-hover.
- **Model Row Click**: Made entire model row clickable to open detail panel, not just the name column.
- **Export Modal Panel**: Removed grey background from Custom Filters panel for consistency.

### Changed
- **Import Modal**: Removed ODS from supported formats list.

---

## [0.3.3] - 2025-12-21

### Fixed
- **Model Row Hover Styling**: Fixed hover effects on table rows that were being overridden by CSS. Rows now properly show elevated background and accent border on hover for both dark and light themes.
- **Cursor Pointer**: Ensured table rows always show pointer cursor to indicate clickability.

---

## [0.3.1] - 2025-12-21

### Added
- **Sync History & Rollback**: Keep last 5 sync snapshots in localStorage with one-click restore. Access via Settings > History & Rollback tab.
- **GitHub Actions CI/CD**: Automated pipeline with TypeScript checking, unit tests on PRs, and multi-platform Electron releases (Windows, macOS, Linux) on tags.
- **Unit Tests**: 74 unit tests for core utilities using Vitest (`format.ts`, `currency.ts`, `mergeLogic.ts`).
- **E2E Tests**: Playwright test suite covering app loading, settings navigation, export modal, and bulk actions.

### Changed
- **Type Safety**: Replaced `any` types with proper TypeScript interfaces in utility functions.
- **CI Pipeline**: Tests now run automatically before builds.

### Fixed
- **Test Setup**: Fixed `vi` import in test setup file.

---

## [0.3.0] - 2025-12-21

### Added
- **Theme System Overhaul**: Complete rewrite of the theming engine for better performance and customization.
- **CSS Upload Validation**: Added validation and toast notifications when uploading custom CSS themes.
- **Web Worker**: Offloaded heavy operations (merging, import processing) to a background thread to prevent UI freezing.
- **Bulk Actions**: Added support for selecting multiple models, bulk delete, and bulk export.
- **Undo Functionality**: Added "Undo" toast for destructive actions like model deletion.
- **UI Refinement**: Standardized checkbox styling (round) across the app and enhanced Favorites visuals.
- **Enhanced Export**: Added a modal wizard to select export scope (Visible, All, or Custom Filters) and format.
- **Favorites System**: Star models to mark them as favorites and filter the list to show only favorites (moved to top of filters).
- **Error Boundaries**: Wrapped key UI sections (Filters, Table, Details) to prevent cascading application crashes.
- **Offline Mode**: Visible indicator when the application is offline.
- **Keyboard Navigation**: Navigate the model list with `j`/`k` or arrows, open with `Enter`, and select with `x`/`Space`.
- **Comparison View**: Compare 2-4 selected models side-by-side to see specs, pricing, and license differences.
- **Quick Filters**: Removed logic-aware filter chips to reduce visual clutter (functionality exists in sidebar).
- **API Key Validation**: Added buffer-based "Verify & Save" functionality for API keys to prevent saving invalid credentials.
- **Rate Limiting**: Implemented consistent rate limiting (50 req/min) for external API calls.
- **TitleBar Adaptation**: TitleBar icon now dynamically adapts to the active theme's colors.
- **Sync History & Rollback**: Keep last 5 sync snapshots in localStorage; restore previous state if sync brings bad data. Settings > History & Rollback tab.
- **GitHub Actions CI/CD**: Automated TypeScript checking on PRs, build on push to main, and multi-platform releases (Windows, macOS, Linux) on version tags.
- **Unit Tests**: Added 74 unit tests for core utilities (`format.ts`, `currency.ts`, `mergeLogic.ts`) using Vitest.
- **E2E Tests**: Added Playwright E2E tests for core flows (app loading, settings, export, bulk actions).

### Changed
- **Default Theme**: Updated to use pure black backgrounds for inputs and cards for a cleaner look.
- **Performance**: Replaced loading spinners with skeleton rows matching the new 12-column grid layout.
- **Table Layout**: Added checkbox column for bulk selection.
- **UI Consistency**: Standardized focus rings and standardized "Delete DB" language across the app.
- **Type Safety**: Replaced many `any` types with proper TypeScript interfaces in utility functions (`currency.ts`, `format.ts`).
- **Removed**: Deprecated "Glass" and "Cyberpunk" themes in favor of the new customizable engine.
- **Removed**: "Optikka" branding replaced with "AI Model DB".

### Fixed
- **Color Persistence**: Fixed issues where custom color selections would not persist after reload.
- **Focus Rings**: Resolved "double focus ring" visual glitches on input fields.
