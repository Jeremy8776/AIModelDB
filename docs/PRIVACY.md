# Privacy

AI Model DB is a desktop app that keeps its database on your computer. The project runs no server. There is no account, no telemetry and no
advertising, and nobody at the project can see what you do in the app.

## What stays on your computer

- The database, its history, your settings and your favourites.
- Your API keys and the values of custom headers. The desktop app encrypts them with the key store of your system. If there is none, it warns you.
- A log file, `app.log`, with errors and the progress of syncs. Keys and tokens are removed before a line is written, and your home folder is
  written as `~`. Two files of about 1 MB are kept. **Settings > System > Open log folder** shows them.

## What goes online, and when

| To | When | What |
|---|---|---|
| The sources you switched on | You start a sync, or search the whole MCP registry | Ordinary web requests, with your key if that source needs one |
| GitHub | Once after the start and once a day while the app is open | A check for a new version |
| Your AI provider | You start a validation, or switch on discovery or the safety check | Facts about models, and your key for that provider |
| Google Translate | During a sync, if you switch on translations. Off for new users | Names and descriptions of models in Chinese, Japanese or Korean |
| An AI agent you connect | You switch on Agent Access. Off by default | The records the agent asks for. Your agent may send them to its own AI provider |

Each service sees your IP address, as with any web request, and has its own privacy policy. Pictures in the app can come from the source that
lists the model. [SECURITY.md](../SECURITY.md#security-considerations) names the services.

**Report a problem** opens a form on GitHub in your browser, with your app version and system filled in. Nothing is sent until you send the form,
and what you send there is public.

## Delete your data

- **Settings > System > Delete DB** removes all models, MCP servers and skills, with the history. Settings and API keys stay.
- To remove everything, uninstall the app and delete its data folder: `%APPDATA%\AI Model DB` on Windows,
  `~/Library/Application Support/AI Model DB` on macOS, `~/.config/AI Model DB` on Linux. On macOS the logs are in `~/Library/Logs/AI Model DB`.
- **Settings > Agent Access > Disconnect** removes the entry that the app wrote into an agent's own settings file.

Questions: [open an issue](https://github.com/Jeremy8776/AIModelDB/issues). Report a security problem [in private](../SECURITY.md#reporting-a-vulnerability).
