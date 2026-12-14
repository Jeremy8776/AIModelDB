/**
 * Agent harness detection and one-click connect.
 *
 * Finds MCP clients installed for this user (by their config folders) and adds
 * or removes the "ai-model-db" entry in each one's MCP config file.
 *
 * Invariants (these are the user's own files):
 * - Only the "ai-model-db" key is touched; every other key is kept as read.
 * - A file that is not plain JSON (comments, trailing commas) is never
 *   rewritten: the user is told to add the entry by hand instead.
 * - The first write to a file keeps a one-time backup next to it
 *   (<file>.aimodeldb-backup), and every write is atomic (temp file + rename).
 * - Pure functions take file text in and return text out, so they are tested
 *   without touching disk; only connect/disconnect/list do file I/O.
 */

const path = require('path');

const ENTRY_NAME = 'ai-model-db';

/**
 * @param {{ home: string, appData: string, platform: string }} env
 *   appData: %APPDATA% on Windows, ~/Library/Application Support on macOS, ~/.config on Linux.
 */
function harnessDefinitions({ home, appData, platform }) {
    const userConfigDir = platform === 'win32' || platform === 'darwin' ? appData : path.join(home, '.config');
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
            id: 'gemini-cli',
            name: 'Gemini CLI',
            marker: path.join(home, '.gemini'),
            configPath: path.join(home, '.gemini', 'settings.json'),
            rootKey: 'mcpServers',
            buildEntry: (url, token) => ({ httpUrl: url, headers: headers(token) }),
            restartHint: 'Start a new Gemini CLI session.',
        },
    ];
}

class UnreadableConfigError extends Error {}

/** Parses config text. Missing or blank file reads as {}. Throws UnreadableConfigError for anything else. */
function parseConfig(text) {
    if (text === null || text === undefined || text.trim() === '') return {};
    let value;
    try { value = JSON.parse(text); } catch { throw new UnreadableConfigError('The file is not plain JSON (it may have comments).'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new UnreadableConfigError('The file does not hold a JSON object.');
    return value;
}

/** 'none' | 'current' | 'stale' (entry exists but URL or token differ) | 'unreadable' */
function entryStatus(text, def, url, token) {
    let config;
    try { config = parseConfig(text); } catch { return 'unreadable'; }
    const entry = config[def.rootKey] && config[def.rootKey][ENTRY_NAME];
    if (!entry) return 'none';
    return JSON.stringify(entry) === JSON.stringify(def.buildEntry(url, token)) ? 'current' : 'stale';
}

function applyEntry(text, def, url, token) {
    const config = parseConfig(text);
    const root = config[def.rootKey] && typeof config[def.rootKey] === 'object' ? config[def.rootKey] : {};
    config[def.rootKey] = { ...root, [ENTRY_NAME]: def.buildEntry(url, token) };
    return `${JSON.stringify(config, null, 2)}\n`;
}

function removeEntry(text, def) {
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
    const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };

    function writeText(file, text) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const backup = `${file}.aimodeldb-backup`;
        if (fs.existsSync(file) && !fs.existsSync(backup)) fs.copyFileSync(file, backup);
        const temp = `${file}.aimodeldb-tmp`;
        fs.writeFileSync(temp, text, { mode: 0o600 });
        fs.renameSync(temp, file);
    }

    function list(url, token) {
        return defs.map(def => ({
            id: def.id,
            name: def.name,
            installed: fs.existsSync(def.marker) || fs.existsSync(def.configPath),
            configPath: def.configPath,
            status: entryStatus(readText(def.configPath), def, url, token),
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

    return { list, connect, disconnect };
}

module.exports = { harnessDefinitions, parseConfig, entryStatus, applyEntry, removeEntry, createHarnessManager, UnreadableConfigError, ENTRY_NAME };
