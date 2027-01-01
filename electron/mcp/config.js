/**
 * The Agent Access settings: what is in mcp-server.json, and reading and writing it.
 *
 * Invariants:
 * - The file is replaced atomically. A corrupt one is kept as <file>.corrupt; one that exists but
 *   cannot be read is never saved over (it holds every sign-in).
 * - A stored token is never replaced because it cannot be read right now (a locked keychain).
 *   Only a file with no token at all, or the user's Regenerate, makes a new one.
 * - Everything but the tokens is known at once. The tokens need the system keychain, so they
 *   follow with openTokens(), and nothing may be saved before that.
 */
const { OUTPUT_FIELDS } = require('./output-schemas');
const { createTokenStore, NO_TOKEN } = require('./token-store');
const { readJsonStore, writeJsonStore } = require('../json-store');

const DEFAULT_PORT = 47821;
const CONFIG_FILE = 'mcp-server.json';

// approve-in-chat is read-write plus review_change: the review view's buttons
// in the agent's chat may approve queued edits. The server cannot tell a click
// in the view from a call by the agent, so it is per client and off by default.
const ACCESS_LEVELS = ['read-write', 'read-only', 'approve-in-chat'];
const WRITE_MODES = ['direct', 'review'];

function isValidPort(port) {
    return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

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

/** @param {{ file: string, secrets: ReturnType<typeof import('../secrets').createSecrets> }} deps */
function createMcpConfig({ file, secrets }) {
    const tokens = createTokenStore(secrets);
    const stored = readJsonStore(file);
    const raw = stored.value;
    let loadError = null;
    let opened = false;
    if (stored.status === 'blocked') {
        loadError = 'The Agent Access settings file could not be read. Restart the app to try again. Changes made now are not saved.';
        console.error('[MCP] Could not read settings:', stored.error);
    } else if (stored.status === 'corrupt') {
        console.error(`[MCP] The settings file was damaged. Kept as ${CONFIG_FILE}.corrupt; starting with new settings.`);
    }

    const config = {
        enabled: raw.enabled === true,
        port: isValidPort(raw.port) ? raw.port : DEFAULT_PORT,
        /** Entries of ./token-store.js. */
        shared: NO_TOKEN,
        agents: {},
        oauth: raw.oauth && typeof raw.oauth === 'object' ? raw.oauth : {},
        writeMode: WRITE_MODES.includes(raw.writeMode) ? raw.writeMode : 'direct',
        access: cleanAccess(raw.access),
        output: cleanOutput(raw.output),
    };
    let encrypted = false;

    /** Call once, when the app is ready. */
    async function openTokens() {
        encrypted = await tokens.canEncrypt();
        const agents = raw.agents && typeof raw.agents === 'object' ? raw.agents : {};
        for (const [id, entry] of Object.entries(agents)) {
            if (id.length <= 50) config.agents[id] = await tokens.open(entry);
        }
        config.shared = await tokens.open(raw);
        // Not while the file cannot be read: agents hold the old token, so a new one helps nobody.
        if (!config.shared.sealed && !loadError) config.shared = await tokens.create();
        opened = true;
    }

    function save() {
        if (loadError || !opened) return false;
        const { enabled, port, oauth, writeMode, access, output, shared } = config;
        const agents = Object.entries(config.agents).filter(([, entry]) => entry.token || entry.sealed);
        if (!shared.sealed || agents.some(([, entry]) => !entry.sealed)) {
            console.error('[MCP] A token could not be encrypted; settings not saved.');
            return false;
        }
        try {
            writeJsonStore(file, {
                enabled, port, oauth, writeMode, access, output, ...shared.sealed,
                agents: Object.fromEntries(agents.map(([id, entry]) => [id, entry.sealed])),
            });
            return true;
        } catch (error) {
            console.error('[MCP] Could not save settings:', error);
            return false;
        }
    }

    return {
        config, openTokens, save,
        createToken: tokens.create,
        tokensEncrypted: () => encrypted,
        error: () => loadError,
    };
}

module.exports = { createMcpConfig, cleanOutput, cleanAccess, isValidPort, DEFAULT_PORT, CONFIG_FILE, ACCESS_LEVELS, WRITE_MODES };
