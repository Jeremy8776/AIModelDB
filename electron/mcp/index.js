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
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { handleMessage } = require('./protocol');
const { createMcpHttpServer } = require('./http-server');
const { TOOLS } = require('./tools');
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
        };
    }

    function saveConfig() {
        const out = { enabled: config.enabled, port: config.port, oauth: config.oauth };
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

    function callTool(name, args) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return Promise.reject(new Error('The AI Model DB window is not open.'));
        const callId = crypto.randomUUID();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(callId);
                reject(new Error('The app did not answer in time. Is the database still loading?'));
            }, TOOL_CALL_TIMEOUT_MS);
            pending.set(callId, { resolve, reject, timer, webContents: win.webContents });
            win.webContents.send('mcp-tool-call', { callId, name, args });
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
    async function askConsent(clientName) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return false;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        const { response } = await dialog.showMessageBox(win, {
            type: 'question',
            buttons: ['Allow', 'Deny'],
            defaultId: 0,
            cancelId: 1,
            noLink: true,
            title: 'Connect an agent',
            message: `Allow "${clientName}" to use AI Model DB?`,
            detail: 'It will be able to search the database and add or update model facts. Hand edits stay protected. You can revoke access in Settings > Agent Access.',
        });
        return response === 0;
    }

    // ── Lifecycle ──────────────────────────────────────────────────────
    const serverInfo = { name: 'ai-model-db', title: 'AI Model DB', version: app.getVersion() };

    async function start() {
        await stop();
        const candidate = createMcpHttpServer({
            port: config.port,
            getToken: () => config.token,
            handle: (message) => handleMessage(message, { serverInfo, tools: TOOLS, callTool }),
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
        return status();
    });

    if (config.enabled) start();
    saveConfig(); // persists a first-run token so it stays stable across launches

    return { stop };
}

module.exports = { registerMcpServer, DEFAULT_PORT, isValidPort };
