/**
 * Main-process owner of the local MCP server: settings, token, lifecycle, IPC.
 *
 * The data lives in the renderer (IndexedDB), so each tools/call is forwarded
 * to the renderer over IPC ('mcp-tool-call') and answered on 'mcp-tool-result'.
 *
 * Invariants:
 * - Off by default. The user turns it on in Settings > Agent Access.
 * - Each agent set up with Connect has its own bearer token, so each has its own access
 *   level and can be revoked alone. The static token is for agents set up by hand, and for
 *   those connected before agents had their own.
 * - A bearer token is 32 random bytes, stored encrypted with safeStorage when available
 *   (./token-store.js). Regenerating the static one locks out every agent that uses it.
 *   A stored token is never replaced because it cannot be read right now (a
 *   locked keychain): the encrypted copy is kept and the panel says so. Only a
 *   file with no token at all, or the user's Regenerate, mints a new one.
 * - The settings file is replaced atomically. A corrupt one is kept as <file>.corrupt; one
 *   that exists but cannot be read is never saved over (it holds every sign-in).
 * - Only the main window's own webContents may answer a tool call.
 * - OAuth clients (one-click SSO, ./oauth.js) need the user to click Allow in
 *   a dialog the app shows, one at a time; their state is persisted as token hashes only.
 * - Each connection (the static token, each connected agent, each OAuth client) is read-write unless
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
const { STATIC_CALLER, tokensMatch } = require('./http-server');
const { createOAuthServer } = require('./oauth');
const { createHarnessManager } = require('./harnesses');
const { createTokenStore, newToken } = require('./token-store');
const { plainName } = require('./record-text');
const { readJsonStore, writeJsonStore } = require('../json-store');

const DEFAULT_PORT = 47821;
const TOOL_CALL_TIMEOUT_MS = 30000;
const MAX_UI_SESSIONS = 200;
const CONFIG_FILE = 'mcp-server.json';

/** The connection id of an agent set up with Connect. */
const agentCallerId = (agentId) => `agent:${agentId}`;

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

/** Where a sign-in goes back to, short enough to read in a prompt. */
function returnAddress(redirectUri) {
    try {
        const url = new URL(redirectUri);
        return plainName(url.host ? `${url.protocol}//${url.host}` : url.protocol, 'unknown', 120);
    } catch {
        return 'unknown';
    }
}

function registerMcpServer({ app, ipcMain, safeStorage, dialog, getMainWindow, isTrusted, onChange = () => {} }) {
    const configPath = path.join(app.getPath('userData'), CONFIG_FILE);
    const tokens = createTokenStore(safeStorage);

    let loadError = null;

    function loadConfig() {
        const stored = readJsonStore(configPath);
        const raw = stored.value;
        if (stored.status === 'blocked') {
            loadError = 'The Agent Access settings file could not be read. Restart the app to try again. Changes made now are not saved.';
            console.error('[MCP] Could not read settings:', stored.error);
        } else if (stored.status === 'corrupt') {
            console.error(`[MCP] The settings file was damaged. Kept as ${CONFIG_FILE}.corrupt; starting with new settings.`);
        }
        const { token, lockedToken } = tokens.open(raw);
        const agents = raw.agents && typeof raw.agents === 'object' ? raw.agents : {};
        return {
            enabled: raw.enabled === true,
            port: isValidPort(raw.port) ? raw.port : DEFAULT_PORT,
            // null while lockedToken holds a token the keychain cannot read yet, or while the
            // file itself cannot be read: agents hold the old token, so a new one helps nobody.
            token: token || (lockedToken || loadError ? null : newToken()),
            lockedToken,
            agents: Object.fromEntries(Object.entries(agents).filter(([id]) => id.length <= 50).map(([id, entry]) => [id, tokens.open(entry)])),
            oauth: raw.oauth && typeof raw.oauth === 'object' ? raw.oauth : {},
            writeMode: WRITE_MODES.includes(raw.writeMode) ? raw.writeMode : 'direct',
            access: cleanAccess(raw.access),
            output: cleanOutput(raw.output),
        };
    }

    function saveConfig() {
        if (loadError) return false;
        const out = {
            enabled: config.enabled, port: config.port, oauth: config.oauth,
            writeMode: config.writeMode, access: config.access, output: config.output,
        };
        try {
            Object.assign(out, tokens.seal(config));
            out.agents = Object.fromEntries(Object.entries(config.agents).map(([id, entry]) => [id, tokens.seal(entry)]));
        } catch (error) {
            console.error('[MCP] Could not encrypt the tokens; settings not saved:', error);
            return false;
        }
        try {
            writeJsonStore(configPath, out);
            return true;
        } catch (error) {
            console.error('[MCP] Could not save settings:', error);
            return false;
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
    /** Stopped from the tray icon until resumed. Not saved: a restart serves again. */
    let paused = false;

    // ── Renderer bridge ────────────────────────────────────────────────
    const pending = new Map();

    function callTool(name, args, options) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return Promise.reject(new Error('The AI Model DB window is not open.'));
        const callId = crypto.randomUUID();
        return new Promise((resolve, reject) => {
            // The renderer cannot be told to stop, so a late write may still
            // land: the message says so, and asks the agent to check first.
            const timer = setTimeout(() => {
                pending.delete(callId);
                reject(new Error('The app did not answer in 30 seconds. Is the database still loading? '
                    + 'A change may still have been applied: read the record again before you retry.'));
            }, TOOL_CALL_TIMEOUT_MS);
            pending.set(callId, { resolve, reject, timer, webContents: win.webContents });
            try {
                win.webContents.send('mcp-tool-call', { callId, name, args, options });
            } catch (error) {
                pending.delete(callId);
                clearTimeout(timer);
                reject(error);
            }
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
    let asking = false;
    async function askConsent(clientName, clientId, redirectUri) {
        // One question at a time, so a program cannot stack prompts until a stray click lands.
        if (asking) return false;
        asking = true;
        try {
            return await showConsent(clientName, clientId, redirectUri);
        } finally {
            asking = false;
        }
    }

    async function showConsent(clientName, clientId, redirectUri) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return false;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        // Deny is the default, so a stray Enter never grants access.
        const { response } = await dialog.showMessageBox(win, {
            type: 'question',
            buttons: ['Deny', 'Allow read-only', 'Allow'],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
            title: 'Connect an agent',
            message: `Allow "${plainName(clientName, 'MCP client')}" to use AI Model DB?`,
            detail: `The app chose this name itself. The sign-in goes back to ${returnAddress(redirectUri)}.\n\n`
                + 'Allow: it can search the database and add or update facts. Read-only: it can search but not change anything. Hand edits stay protected either way. You can change this or revoke access in Settings > Agent Access.',
        });
        if (typeof clientId === 'string' && (response === 1 || response === 2)) {
            const current = config.access[clientId];
            // Allow restores write access to a client made read-only before; approve-in-chat stays.
            const next = response === 1 ? 'read-only' : current === 'read-only' ? undefined : current;
            if (next !== current) {
                const { [clientId]: _previous, ...rest } = config.access;
                config.access = next ? { ...rest, [clientId]: next } : rest;
                saveConfig();
            }
        }
        return response === 1 || response === 2;
    }

    // ── Per-connection context ─────────────────────────────────────────
    // Which connections announced MCP Apps support at initialize (memory only:
    // a client initializes again on every new connection). Keyed by session id,
    // so a CLI agent and a desktop app sharing the static token each get their
    // own answer; a client that sends no session id falls back to its caller id.
    const uiCallers = new Map();
    const accessOf = (callerId) => config.access[callerId] || 'read-write';
    const uiKey = (callerId, sessionId) => (sessionId ? `${callerId}\u0000${sessionId}` : callerId);

    function contextFor(caller, sessionId = null) {
        if (!caller) throw new Error('Unknown caller.');
        const who = caller;
        const access = accessOf(who.id);
        const canApprove = access === 'approve-in-chat';
        const sessionKnown = sessionId !== null && uiCallers.has(uiKey(who.id, sessionId));
        return {
            serverInfo,
            tools: TOOLS,
            canWrite: access !== 'read-only',
            canApprove,
            supportsUi: uiCallers.get(sessionKnown ? uiKey(who.id, sessionId) : who.id) === true,
            output: { format: config.output.format },
            onInitialize: ({ supportsUi }) => {
                if (sessionId) {
                    uiCallers.set(uiKey(who.id, sessionId), supportsUi);
                    if (uiCallers.size > MAX_UI_SESSIONS) uiCallers.delete(uiCallers.keys().next().value);
                }
                uiCallers.set(who.id, supportsUi);
            },
            callTool: (name, args) => callTool(name, args, {
                writeMode: config.writeMode,
                output: { detail: config.output.detail, fields: config.output.fields },
                client: who.id === STATIC_CALLER.id ? undefined : who.name,
                approveInChat: canApprove,
            }),
        };
    }

    // ── Agents set up with Connect ─────────────────────────────────────
    const connectedAgents = () => Object.keys(config.agents)
        .map(id => ({ id: agentCallerId(id), agentId: id, name: harnesses.nameOf(id) }))
        .filter(agent => agent.name);

    function agentForToken(given) {
        const found = connectedAgents().find(agent => tokensMatch(given, config.agents[agent.agentId].token));
        return found ? { id: found.id, name: found.name } : null;
    }

    const listAgents = () => harnesses.list(status().url, config.token || '', (id) => config.agents[id]?.token || null);

    function connectAgent(id) {
        if (!harnesses.nameOf(id)) throw new Error(`This agent cannot be connected: ${id}`);
        const before = { agents: config.agents, access: config.access };
        const wasShared = listAgents().some(agent => agent.id === id && agent.status === 'shared');
        const token = config.agents[id]?.token || newToken();
        config.agents = { ...config.agents, [id]: { token, lockedToken: null } };
        // Its own token never gives an agent more than the shared one it had, and a user who
        // made the shared token read-only expects the same of a new agent.
        const shared = config.access[STATIC_CALLER.id];
        if (!config.access[agentCallerId(id)] && shared && (wasShared || shared === 'read-only')) {
            config.access = { ...config.access, [agentCallerId(id)]: shared };
        }
        try {
            // Saved first: an agent must not hold a token that is gone after a restart.
            if (!saveConfig()) throw new Error(loadError || 'The Agent Access settings could not be saved, so the agent was not connected.');
            harnesses.connect(id, status().url, token);
        } catch (error) {
            Object.assign(config, before);
            saveConfig();
            throw error;
        }
    }

    /** Its access level stays, so that connecting again does not undo "Read only". */
    function dropAgentToken(id) {
        const { [id]: _dropped, ...rest } = config.agents;
        config.agents = rest;
        forgetUi(agentCallerId(id));
        saveConfig();
    }

    function forgetUi(callerId) {
        for (const key of [...uiCallers.keys()]) if (key === callerId || key.startsWith(`${callerId}\u0000`)) uiCallers.delete(key);
    }

    // ── Lifecycle ──────────────────────────────────────────────────────
    const serverInfo = { name: 'ai-model-db', title: 'AI Model DB', version: app.getVersion() };

    /**
     * Binds the new port before the running server is stopped, so a port that
     * is in use leaves the working server as it was. Returns whether it bound.
     */
    async function start(port = config.port) {
        const candidate = createMcpHttpServer({
            port,
            getToken: () => config.token,
            agentForToken,
            handle: (message, caller, sessionId) => handleMessage(message, contextFor(caller, sessionId)),
            oauth,
            askConsent,
        });
        if (server && server.port === port) await stop(); // same port: free it first
        try {
            await candidate.start();
        } catch (error) {
            lastError = error && error.code === 'EADDRINUSE'
                ? `Port ${port} is already in use. Pick another port.`
                : (error && error.message) || 'Could not start the server';
            console.error('[MCP] Start failed:', error);
            return false;
        }
        await stop();
        server = Object.assign(candidate, { port });
        lastError = null;
        return true;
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
            paused,
            port: config.port,
            url: `http://127.0.0.1:${config.port}/mcp`,
            token: config.token || '',
            tokenLocked: !config.token,
            tokenEncrypted: tokens.canEncrypt(),
            error: lastError || loadError,
            authorisedApps: oauth.authorisedClients().map(c => c.clientName),
            writeMode: config.writeMode,
            output: config.output,
            outputFields: OUTPUT_FIELDS,
            clients: [
                { id: STATIC_CALLER.id, name: STATIC_CALLER.name, access: accessOf(STATIC_CALLER.id), oauth: false },
                ...connectedAgents().map(a => ({ id: a.id, name: a.name, access: accessOf(a.id), oauth: false, agent: true })),
                ...oauth.authorisedClients().map(c => ({ id: c.clientId, name: c.clientName, access: accessOf(c.clientId), oauth: true })),
            ],
        };
    }

    // ── Settings IPC ───────────────────────────────────────────────────
    ipcMain.handle('mcp-get-status', (event) => (isTrusted(event) ? status() : null));

    ipcMain.handle('mcp-set-enabled', async (event, enabled) => {
        if (!isTrusted(event)) return null;
        config.enabled = enabled === true;
        paused = false;
        saveConfig();
        if (config.enabled) await start(); else { await stop(); lastError = null; }
        onChange();
        return status();
    });

    ipcMain.handle('mcp-set-port', async (event, port) => {
        if (!isTrusted(event)) return null;
        if (!isValidPort(port)) return { ...status(), error: 'Port must be a whole number from 1024 to 65535.' };
        // The old port stays saved, and keeps serving, unless the new one binds.
        if (config.enabled && !paused && !(await start(port))) return status();
        config.port = port;
        saveConfig();
        return status();
    });

    ipcMain.handle('mcp-regenerate-token', (event) => {
        if (!isTrusted(event)) return null;
        config.token = newToken();
        config.lockedToken = null;
        saveConfig();
        return status();
    });

    // ── Agent detection and one-click connect ──────────────────────────
    ipcMain.handle('mcp-list-agents', (event) => (isTrusted(event) ? listAgents() : null));

    const changeAgent = (action) => async (event, id) => {
        if (!isTrusted(event)) return null;
        try {
            action(String(id));
            return { ok: true, agents: listAgents() };
        } catch (error) {
            return { ok: false, error: error.message, agents: listAgents() };
        }
    };
    ipcMain.handle('mcp-connect-agent', changeAgent(connectAgent));
    ipcMain.handle('mcp-disconnect-agent', changeAgent((id) => { harnesses.disconnect(id); dropAgentToken(id); }));

    ipcMain.handle('mcp-revoke-sso', (event) => {
        if (!isTrusted(event)) return null;
        oauth.revokeAll();
        const keep = ([id]) => id === STATIC_CALLER.id || id.startsWith(agentCallerId(''));
        config.access = Object.fromEntries(Object.entries(config.access).filter(keep));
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
        const known = id === STATIC_CALLER.id || connectedAgents().some(a => a.id === id) || oauth.authorisedClients().some(c => c.clientId === id);
        if (!known || !ACCESS_LEVELS.includes(level)) return status();
        config.access = { ...config.access, [id]: level };
        saveConfig();
        return status();
    });

    ipcMain.handle('mcp-revoke-client', (event, id) => {
        if (!isTrusted(event)) return null;
        const agent = connectedAgents().find(a => a.id === id);
        if (agent) {
            dropAgentToken(agent.agentId);
        } else if (typeof id === 'string' && oauth.revokeClient(id)) {
            const { [id]: _dropped, ...rest } = config.access;
            config.access = rest;
            forgetUi(id);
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

    return {
        stop,
        isEnabled: () => config.enabled,
        isPaused: () => paused,
        /** The tray's "Pause agents": agents are refused until resume, the setting stays on. */
        async pause() { paused = true; await stop(); },
        async resume() { paused = false; if (config.enabled) await start(); },
    };
}

module.exports = { registerMcpServer, DEFAULT_PORT, isValidPort, cleanOutput, cleanAccess };
