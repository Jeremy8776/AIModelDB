/**
 * Agent harness detection and one-click connect.
 *
 * Finds MCP clients installed for this user (by their config folders) and adds
 * or removes the "ai-model-db" entry in each one's MCP config file.
 *
 * Invariants (these are the user's own files):
 * - Only the "ai-model-db" key is touched; every other key is kept as read.
 * - JSON files that are not plain JSON (comments, trailing commas) are never
 *   rewritten: the user is told to add the entry by hand instead. YAML (Hermes)
 *   and TOML (Codex) go through the block editors in ./config-formats.js.
 * - A file that exists but cannot be read (locked, no permission) is never written: only
 *   "file missing" counts as empty.
 * - The first write to a file keeps a one-time backup next to it
 *   (<file>.aimodeldb-backup), and every write is atomic (temp file + rename).
 * - Pure functions take file text in and return text out, so they are tested
 *   without touching disk; only connect/disconnect/list do file I/O.
 */

const path = require('path');
const formats = require('./config-formats');

const { UnreadableConfigError } = formats;

const ENTRY_NAME = 'ai-model-db';

/**
 * @param {{ home: string, appData: string, localAppData?: string, platform: string }} env
 *   appData: %APPDATA% on Windows, ~/Library/Application Support on macOS, ~/.config on Linux.
 *   localAppData: %LOCALAPPDATA% on Windows (Hermes lives there).
 * Each definition: format 'json' (default), 'yaml' or 'toml'; launcherOnly
 * marks an app that runs other agents and has no MCP config of its own.
 */
function harnessDefinitions({ home, appData, localAppData, platform }) {
    const userConfigDir = platform === 'win32' || platform === 'darwin' ? appData : path.join(home, '.config');
    const hermesHome = platform === 'win32' ? path.join(localAppData || path.join(home, 'AppData', 'Local'), 'hermes') : path.join(home, '.hermes');
    const headers = (token) => ({ Authorization: `Bearer ${token}` });
    return [
        {
            id: 'claude-code',
            name: 'Claude Code',
            marker: path.join(home, '.claude'),
            configPath: path.join(home, '.claude.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ type: 'http', url, headers: headers(token) }),
            restartHint: 'Start a new Claude Code session.',
        },
        {
            id: 'claude-desktop',
            name: 'Claude Desktop',
            marker: path.join(userConfigDir, 'Claude'),
            configPath: path.join(userConfigDir, 'Claude', 'claude_desktop_config.json'),
            rootKey: 'mcpServers',
            // Claude Desktop's config file only runs local (stdio) servers, so bridge with mcp-remote.
            // The header goes through an env var because Windows splits spaces in args.
            buildEntry: (url, token) => ({
                command: 'npx',
                args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${AI_MODEL_DB_AUTH}'],
                env: { AI_MODEL_DB_AUTH: `Bearer ${token}` },
            }),
            restartHint: 'Quit and reopen Claude Desktop. Needs Node.js for npx.',
        },
        {
            id: 'cursor',
            name: 'Cursor',
            marker: path.join(home, '.cursor'),
            configPath: path.join(home, '.cursor', 'mcp.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ url, headers: headers(token) }),
            restartHint: 'Cursor picks it up in Settings > MCP.',
        },
        {
            id: 'windsurf',
            name: 'Windsurf',
            marker: path.join(home, '.codeium', 'windsurf'),
            configPath: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ serverUrl: url, headers: headers(token) }),
            restartHint: 'Refresh the MCP list in Windsurf.',
        },
        {
            id: 'vscode',
            name: 'VS Code',
            marker: path.join(userConfigDir, 'Code', 'User'),
            configPath: path.join(userConfigDir, 'Code', 'User', 'mcp.json'),
            rootKey: 'servers',
            buildEntry: (url, token) => ({ type: 'http', url, headers: headers(token) }),
            restartHint: 'Start the server from the MCP view in VS Code.',
        },
        {
            id: 'antigravity',
            name: 'Antigravity',
            // The app, the IDE and the CLI read this one file. Its own folder is the marker,
            // because .gemini alone may belong to Gemini CLI.
            marker: path.join(home, '.gemini', 'config'),
            configPath: path.join(home, '.gemini', 'config', 'mcp_config.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ serverUrl: url, headers: headers(token) }),
            restartHint: 'In Antigravity, open the MCP servers list and restart the server. In the CLI, run /mcp.',
        },
        {
            id: 'gemini-cli',
            name: 'Gemini CLI',
            // Antigravity has a folder in .gemini too, so look for Gemini CLI's own file.
            marker: path.join(home, '.gemini', 'settings.json'),
            configPath: path.join(home, '.gemini', 'settings.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ httpUrl: url, headers: headers(token) }),
            restartHint: 'Start a new Gemini CLI session.',
        },
        {
            id: 'kiro',
            name: 'Kiro',
            marker: path.join(home, '.kiro'),
            configPath: path.join(home, '.kiro', 'settings', 'mcp.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ url, headers: headers(token) }),
            restartHint: 'Kiro reloads MCP servers when the file changes.',
        },
        {
            id: 'lm-studio',
            name: 'LM Studio',
            marker: path.join(home, '.lmstudio'),
            configPath: path.join(home, '.lmstudio', 'mcp.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ url, headers: headers(token) }),
            restartHint: 'Turn the server on under Integrations in LM Studio chat.',
        },
        {
            id: 'codex',
            name: 'Codex',
            format: 'toml',
            marker: path.join(home, '.codex'),
            configPath: path.join(home, '.codex', 'config.toml'),
            rootKey: 'mcp_servers',
            buildEntry: (url, token) => ({ url, http_headers: headers(token) }),
            restartHint: 'Start a new Codex session.',
        },
        {
            id: 'hermes',
            name: 'Hermes Agent',
            format: 'yaml',
            marker: hermesHome,
            configPath: path.join(hermesHome, 'config.yaml'),
            rootKey: 'mcp_servers',
            buildEntry: (url, token) => ({ url, headers: headers(token), enabled: true }),
            restartHint: 'Start a new Hermes session.',
        },
        {
            id: 'ollama',
            name: 'Ollama',
            launcherOnly: true,
            marker: path.join(home, '.ollama'),
            configPath: path.join(home, '.ollama', 'config.json'),
            restartHint: '',
        },
    ];
}

/** Parses config text. Missing or blank file reads as {}. Throws UnreadableConfigError for anything else. */
function parseConfig(text) {
    if (text === null || text === undefined || text.trim() === '') return {};
    let value;
    try { value = JSON.parse(text); } catch { throw new UnreadableConfigError('The file is not plain JSON (it may have comments).'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new UnreadableConfigError('The file does not hold a JSON object.');
    return value;
}

/** JSON with object keys sorted, so equal values written in another key order compare equal. */
const canonical = (value) => JSON.stringify(value, (_key, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : v));

/** 'none' | 'current' | 'stale' (entry exists but URL or token differ) | 'unreadable' | 'launcher' */
function entryStatus(text, def, url, token) {
    if (def.launcherOnly) return 'launcher';
    if (def.format === 'yaml' || def.format === 'toml') {
        const editor = formats[def.format];
        try {
            const found = editor.read(text, def.rootKey, ENTRY_NAME);
            if (found === null) return 'none';
            return found === editor.expected(text, def.rootKey, ENTRY_NAME, def.buildEntry(url, token)) ? 'current' : 'stale';
        } catch {
            return 'unreadable';
        }
    }
    let config;
    try { config = parseConfig(text); } catch { return 'unreadable'; }
    const entry = config[def.rootKey] && config[def.rootKey][ENTRY_NAME];
    if (!entry) return 'none';
    return canonical(entry) === canonical(def.buildEntry(url, token)) ? 'current' : 'stale';
}

function applyEntry(text, def, url, token) {
    if (def.launcherOnly) throw new Error(`${def.name} has no MCP config of its own. Connect the agents it runs.`);
    if (def.format === 'yaml' || def.format === 'toml') return formats[def.format].apply(text, def.rootKey, ENTRY_NAME, def.buildEntry(url, token));
    const config = parseConfig(text);
    const root = config[def.rootKey] && typeof config[def.rootKey] === 'object' ? config[def.rootKey] : {};
    config[def.rootKey] = { ...root, [ENTRY_NAME]: def.buildEntry(url, token) };
    return `${JSON.stringify(config, null, 2)}\n`;
}

function removeEntry(text, def) {
    if (def.launcherOnly) return null;
    if (def.format === 'yaml' || def.format === 'toml') return formats[def.format].remove(text, def.rootKey, ENTRY_NAME);
    const config = parseConfig(text);
    if (!config[def.rootKey] || !config[def.rootKey][ENTRY_NAME]) return null; // nothing to do
    const { [ENTRY_NAME]: _removed, ...rest } = config[def.rootKey];
    config[def.rootKey] = rest;
    return `${JSON.stringify(config, null, 2)}\n`;
}

/** File I/O around the pure functions. `fs` is injected so tests can use a fake. */
function createHarnessManager({ fs, env }) {
    const defs = harnessDefinitions(env);
    const byId = (id) => {
        const def = defs.find(d => d.id === id);
        if (!def) throw new Error(`Unknown agent: ${id}`);
        return def;
    };
    /** File text, or null when there is no file. Any other failure throws. */
    const readText = (file) => {
        try {
            return fs.readFileSync(file, 'utf8');
        } catch (error) {
            if (error && error.code === 'ENOENT') return null;
            throw new UnreadableConfigError(`${file} could not be read (${(error && error.code) || 'unknown error'}), so nothing was changed. Close the agent and try again.`);
        }
    };

    // A config linked from a dotfiles repo is written through the link: the
    // rename replaces the real file, and the link stays a link.
    const resolveLink = (file) => { try { return fs.realpathSync(file); } catch { return file; } };

    function writeText(file, text) {
        const target = resolveLink(file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const backup = `${target}.aimodeldb-backup`;
        if (fs.existsSync(target) && !fs.existsSync(backup)) fs.copyFileSync(target, backup);
        const temp = `${target}.aimodeldb-tmp`;
        fs.writeFileSync(temp, text, { mode: 0o600 });
        fs.renameSync(temp, target);
    }

    /** As entryStatus, plus 'shared': connected, but with the shared token from before agents had their own. */
    function statusOf(def, url, token, ownToken) {
        let text;
        try { text = readText(def.configPath); } catch { return def.launcherOnly ? 'launcher' : 'unreadable'; }
        const status = entryStatus(text, def, url, ownToken || token);
        if (status === 'current' && !ownToken) return 'shared';
        return status === 'stale' && ownToken && entryStatus(text, def, url, token) === 'current' ? 'shared' : status;
    }

    /** `tokenOf(id)` gives the agent's own token, or null when it has none. */
    function list(url, token, tokenOf = () => token) {
        return defs.map(def => ({
            id: def.id,
            name: def.name,
            installed: fs.existsSync(def.marker) || fs.existsSync(def.configPath),
            configPath: def.configPath,
            status: statusOf(def, url, token, tokenOf(def.id)),
            restartHint: def.restartHint,
        }));
    }

    function connect(id, url, token) {
        const def = byId(id);
        writeText(def.configPath, applyEntry(readText(def.configPath), def, url, token));
    }

    function disconnect(id) {
        const def = byId(id);
        const next = removeEntry(readText(def.configPath), def);
        if (next !== null) writeText(def.configPath, next);
    }

    return { list, connect, disconnect, nameOf: (id) => defs.find(d => d.id === id && !d.launcherOnly)?.name ?? null };
}

module.exports = { harnessDefinitions, parseConfig, entryStatus, applyEntry, removeEntry, createHarnessManager, UnreadableConfigError, ENTRY_NAME };
