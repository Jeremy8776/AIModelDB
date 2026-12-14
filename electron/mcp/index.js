/**
 * Main-process owner of the local MCP server: settings, token, lifecycle, IPC.
 *
 * The data lives in the renderer (IndexedDB), so each tools/call is forwarded
 * to the renderer over IPC ('mcp-tool-call') and answered on 'mcp-tool-result'.
 *
 * Invariants:
 * - Off by default. The user turns it on in Settings > Agent Access.
 * - The bearer token is 32 random bytes, stored encrypted with safeStorage when
 *   available. Regenerating it locks out every agent configured with the old one.
 * - Only the main window's own webContents may answer a tool call.
 * - OAuth clients (one-click SSO, ./oauth.js) need the user to click Allow in
 *   a dialog the app shows; their state is persisted as token hashes only.
 * - Each connection (the static token, each OAuth client) is read-write unless
 *   the user made it read-only. protocol.js hides and refuses write tools for
 *   read-only connections; the renderer is never asked.
 * - writeMode "review" makes the renderer queue agent writes for the user.
 * - Only "approve-in-chat" connections may run review_change (protocol.js
 *   refuses the rest; the renderer checks options.approveInChat again).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { handleMessage } = require('./protocol');
const { createMcpHttpServer } = require('./http-server');
const { TOOLS } = require('./tools');
const { OUTPUT_FIELDS } = require('./output-schemas');
const { STATIC_CALLER } = require('./http-server');
const { createOAuthServer } = require('./oauth');
const { createHarnessManager } = require('./harnesses');

const DEFAULT_PORT = 47821;
const TOOL_CALL_TIMEOUT_MS = 30000;
const CONFIG_FILE = 'mcp-server.json';

function newToken() {
    return crypto.randomBytes(32).toString('base64url');
}

function isValidPort(port) {
    return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

// approve-in-chat is read-write plus review_change: the review view's buttons
// in the agent's chat may approve queued edits. The server cannot tell a click
// in the view from a call by the agent, so it is per client and off by default.
const ACCESS_LEVELS = ['read-write', 'read-only', 'approve-in-chat'];
const WRITE_MODES = ['direct', 'review'];

/** Output settings from the file or the renderer, with anything unknown dropped. */
function cleanOutput(raw) {
    const value = raw && typeof raw === 'object' ? raw : {};
    return {
        format: value.format === 'markdown' ? 'markdown' : 'json',
        detail: value.detail === 'full' ? 'full' : 'compact',
        fields: Array.isArray(value.fields) ? [...new Set(value.fields.filter(f => OUTPUT_FIELDS.includes(f)))] : [],
    };
}

function cleanAccess(raw) {
    const out = {};
    if (raw && typeof raw === 'object') {
        for (const [id, level] of Object.entries(raw)) {
            if (id.length <= 100 && ACCESS_LEVELS.includes(level)) out[id] = level;
        }
    }
    return out;
}

function registerMcpServer({ app, ipcMain, safeStorage, dialog, getMainWindow, isTrusted }) {
    const configPath = path.join(app.getPath('userData'), CONFIG_FILE);
    const canEncrypt = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };

    function loadConfig() {
        let raw = {};
        try { raw = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { /* first run */ }
        let token = null;
        if (typeof raw.tokenEncrypted === 'string' && canEncrypt()) {
            try { token = safeStorage.decryptString(Buffer.from(raw.tokenEncrypted, 'hex')); } catch { token = null; }
        } else if (typeof raw.token === 'string') {
            token = raw.token;
        }
        return {
            enabled: raw.enabled === true,
            port: isValidPort(raw.port) ? raw.port : DEFAULT_PORT,
            token: token || newToken(),
            oauth: raw.oauth && typeof raw.oauth === 'object' ? raw.oauth : {},
            writeMode: WRITE_MODES.includes(raw.writeMode) ? raw.writeMode : 'direct',
            access: cleanAccess(raw.access),
            output: cleanOutput(raw.output),
        };
    }

    function saveConfig() {
        const out = {
            enabled: config.enabled, port: config.port, oauth: config.oauth,
            writeMode: config.writeMode, access: config.access, output: config.output,
        };
        if (canEncrypt()) out.tokenEncrypted = safeStorage.encryptString(config.token).toString('hex');
        else out.token = config.token; // shortcut: plain file when the OS keychain is unavailable (some Linux desktops); acceptable for a localhost-only token
        try {
            fs.writeFileSync(configPath, JSON.stringify(out, null, 2), { mode: 0o600 });
        } catch (error) {
            console.error('[MCP] Could not save settings:', error);
        }
    }

    const config = loadConfig();
    const oauth = createOAuthServer({
        state: config.oauth,
        onChange: (state) => { config.oauth = state; saveConfig(); },
    });
    const harnesses = createHarnessManager({
        fs,
        env: { home: app.getPath('home'), appData: app.getPath('appData'), localAppData: process.env.LOCALAPPDATA, platform: process.platform },
    });
    let server = null;
    let lastError = null;

    // ── Renderer bridge ────────────────────────────────────────────────
    const pending = new Map();

    function callTool(name, args, options) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return Promise.reject(new Error('The AI Model DB window is not open.'));
        const callId = crypto.randomUUID();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(callId);
                reject(new Error('The app did not answer in time. Is the database still loading?'));
            }, TOOL_CALL_TIMEOUT_MS);
            pending.set(callId, { resolve, reject, timer, webContents: win.webContents });
            win.webContents.send('mcp-tool-call', { callId, name, args, options });
        });
    }

    ipcMain.on('mcp-tool-result', (event, payload) => {
        const entry = payload && pending.get(payload.callId);
        if (!entry || event.sender !== entry.webContents) return;
        pending.delete(payload.callId);
        clearTimeout(entry.timer);
        if (payload.ok) entry.resolve(payload.value);
        else entry.reject(new Error(typeof payload.error === 'string' ? payload.error : 'Tool failed'));
    });

    // ── One-click SSO consent ──────────────────────────────────────────
    async function askConsent(clientName, clientId) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return false;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        const { response } = await dialog.showMessageBox(win, {
            type: 'question',
            buttons: ['Allow', 'Allow read-only', 'Deny'],
            defaultId: 0,
            cancelId: 2,
            noLink: true,
            title: 'Connect an agent',
            message: `Allow "${clientName}" to use AI Model DB?`,
            detail: 'Allow: it can search the database and add or update facts. Read-only: it can search but not change anything. Hand edits stay protected either way. You can change this or revoke access in Settings > Agent Access.',
        });
        if (response === 1 && typeof clientId === 'string') {
            config.access = { ...config.access, [clientId]: 'read-only' };
            saveConfig();
        }
        return response === 0 || response === 1;
    }

    // ── Per-connection context ─────────────────────────────────────────
    // Which callers announced MCP Apps support at initialize (memory only: a
    // client initializes again on every new connection).
    const uiCallers = new Map();
    const accessOf = (callerId) => config.access[callerId] || 'read-write';

    function contextFor(caller) {
        const who = caller || STATIC_CALLER;
        const access = accessOf(who.id);
        const canApprove = access === 'approve-in-chat';
        return {
            serverInfo,
            tools: TOOLS,
            canWrite: access !== 'read-only',
            canApprove,
            supportsUi: uiCallers.get(who.id) === true,
            output: { format: config.output.format },
            onInitialize: ({ supportsUi }) => { uiCallers.set(who.id, supportsUi); },
            callTool: (name, args) => callTool(name, args, {
                writeMode: config.writeMode,
                output: { detail: config.output.detail, fields: config.output.fields },
                client: who.id === STATIC_CALLER.id ? undefined : who.name,
                approveInChat: canApprove,
            }),
        };
    }

    // ── Lifecycle ──────────────────────────────────────────────────────
    const serverInfo = { name: 'ai-model-db', title: 'AI Model DB', version: app.getVersion() };

    async function start() {
        await stop();
        const candidate = createMcpHttpServer({
            port: config.port,
            getToken: () => config.token,
            handle: (message, caller) => handleMessage(message, contextFor(caller)),
            oauth,
            askConsent,
        });
        try {
            await candidate.start();
            server = candidate;
            lastError = null;
        } catch (error) {
            lastError = error && error.code === 'EADDRINUSE'
                ? `Port ${config.port} is already in use. Pick another port.`
                : (error && error.message) || 'Could not start the server';
            console.error('[MCP] Start failed:', error);
        }
    }

    async function stop() {
        if (server) {
            const old = server;
            server = null;
            await old.stop();
        }
    }

    function status() {
        return {
            enabled: config.enabled,
            running: Boolean(server && server.listening),
            port: config.port,
            url: `http://127.0.0.1:${config.port}/mcp`,
            token: config.token,
            error: lastError,
            authorisedApps: oauth.authorisedClients().map(c => c.clientName),
            writeMode: config.writeMode,
            output: config.output,
            outputFields: OUTPUT_FIELDS,
            clients: [
                { id: STATIC_CALLER.id, name: STATIC_CALLER.name, access: accessOf(STATIC_CALLER.id), oauth: false },
                ...oauth.authorisedClients().map(c => ({ id: c.clientId, name: c.clientName, access: accessOf(c.clientId), oauth: true })),
            ],
        };
    }

    // ── Settings IPC ───────────────────────────────────────────────────
    ipcMain.handle('mcp-get-status', (event) => (isTrusted(event) ? status() : null));

    ipcMain.handle('mcp-set-enabled', async (event, enabled) => {
        if (!isTrusted(event)) return null;
        config.enabled = enabled === true;
        saveConfig();
        if (config.enabled) await start(); else { await stop(); lastError = null; }
        return status();
    });

    ipcMain.handle('mcp-set-port', async (event, port) => {
        if (!isTrusted(event)) return null;
        if (!isValidPort(port)) return { ...status(), error: 'Port must be a whole number from 1024 to 65535.' };
        config.port = port;
        saveConfig();
        if (config.enabled) await start();
        return status();
    });

    ipcMain.handle('mcp-regenerate-token', (event) => {
        if (!isTrusted(event)) return null;
        config.token = newToken();
        saveConfig();
        return status();
    });

    // ── Agent detection and one-click connect ──────────────────────────
    ipcMain.handle('mcp-list-agents', (event) => (isTrusted(event) ? harnesses.list(status().url, config.token) : null));

    const changeAgent = (action) => async (event, id) => {
        if (!isTrusted(event)) return null;
        try {
            action(String(id));
            return { ok: true, agents: harnesses.list(status().url, config.token) };
        } catch (error) {
            return { ok: false, error: error.message, agents: harnesses.list(status().url, config.token) };
        }
    };
    ipcMain.handle('mcp-connect-agent', changeAgent((id) => harnesses.connect(id, status().url, config.token)));
    ipcMain.handle('mcp-disconnect-agent', changeAgent((id) => harnesses.disconnect(id)));

    ipcMain.handle('mcp-revoke-sso', (event) => {
        if (!isTrusted(event)) return null;
        oauth.revokeAll();
        config.access = config.access.static ? { static: config.access.static } : {};
        uiCallers.clear();
        saveConfig();
        return status();
    });

    // ── Trust and output settings ──────────────────────────────────────
    ipcMain.handle('mcp-set-write-mode', (event, mode) => {
        if (!isTrusted(event)) return null;
        if (!WRITE_MODES.includes(mode)) return status();
        config.writeMode = mode;
        saveConfig();
        return status();
    });

    ipcMain.handle('mcp-set-client-access', (event, id, level) => {
        if (!isTrusted(event)) return null;
        const known = id === STATIC_CALLER.id || oauth.authorisedClients().some(c => c.clientId === id);
        if (!known || !ACCESS_LEVELS.includes(level)) return status();
        config.access = { ...config.access, [id]: level };
        saveConfig();
        return status();
    });

    ipcMain.handle('mcp-revoke-client', (event, id) => {
        if (!isTrusted(event)) return null;
        if (typeof id === 'string' && oauth.revokeClient(id)) {
            const { [id]: _dropped, ...rest } = config.access;
            config.access = rest;
            uiCallers.delete(id);
            saveConfig();
        }
        return status();
    });

    ipcMain.handle('mcp-set-output', (event, output) => {
        if (!isTrusted(event)) return null;
        config.output = cleanOutput(output);
        saveConfig();
        return status();
    });

    if (config.enabled) start();
    saveConfig(); // persists a first-run token so it stays stable across launches

    return { stop };
}

module.exports = { registerMcpServer, DEFAULT_PORT, isValidPort, cleanOutput, cleanAccess };
