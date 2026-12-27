/**
 * User-approved AI hosts outside the fixed allowlist: a self-hosted gateway, LM Studio, or
 * Ollama on another machine or port.
 *
 * This widens the network boundary, so:
 *  - The list lives in userData/custom-origins.json, written only here. The renderer can ask,
 *    never write, and nothing in the renderer's own settings is trusted.
 *  - Adding an origin always needs a click on Allow in a native dialog that names the exact
 *    origin. Deny is the default button and the result of Escape.
 *  - An entry is one exact origin (scheme + host + port). No wildcards, no suffixes.
 *  - Link-local and cloud metadata addresses can never be added (security.approvableOrigin).
 *  - Only proxy-request reads this list. The image and import routes do not.
 *  - A list that cannot be read counts as empty (fail closed), and is not saved over.
 */
const path = require('path');
const { approvableOrigin, isFixedProxyUrl } = require('./security');
const { readJsonStore, writeJsonStore } = require('./json-store');

const FILE_NAME = 'custom-origins.json';
const MAX_ORIGINS = 50;
const SAVE_FAILED = 'The approved list could not be saved. Restart the app and try again.';

/** Saved entries that still pass today's rules, in exact origin form. */
function cleanOrigins(raw) {
    const out = new Set();
    for (const entry of Array.isArray(raw) ? raw : []) {
        try {
            if (approvableOrigin(entry) === entry) out.add(entry);
        } catch { /* no longer allowed, or edited by hand: drop it */ }
    }
    return [...out].slice(0, MAX_ORIGINS);
}

function createCustomOrigins({ app, dialog, getMainWindow }) {
    const file = path.join(app.getPath('userData'), FILE_NAME);
    const stored = readJsonStore(file);
    if (stored.status === 'blocked') console.error('[CustomOrigins] Could not read the approved list:', stored.error.message);
    let origins = cleanOrigins(stored.value.origins);
    let asking = false;

    /** Returns whether the new list is on disk. The list in memory changes only then. */
    function save(next) {
        if (stored.status === 'blocked') return false;
        try {
            writeJsonStore(file, { origins: next });
        } catch (error) {
            console.error('[CustomOrigins] Could not save the approved list:', error.message);
            return false;
        }
        origins = next;
        return true;
    }

    async function ask(origin) {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return false;
        const plain = origin.startsWith('http:');
        const { response } = await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: ['Deny', 'Allow'],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
            title: 'Allow this address?',
            message: `Allow AI Model DB to connect to ${origin}?`,
            detail: 'AI requests for this provider, including its API key, any custom headers and the model data being checked, will be sent there. '
                + 'Only allow an address you set up or trust.'
                + (plain ? '\n\nThis address uses http, so the traffic is not encrypted.' : ''),
        });
        return response === 1;
    }

    async function approve(rawUrl) {
        let origin;
        try {
            origin = approvableOrigin(rawUrl);
        } catch (error) {
            return { approved: false, error: error.message };
        }
        if (isFixedProxyUrl(rawUrl) || origins.includes(origin)) return { approved: true, origin };
        if (stored.status === 'blocked') return { approved: false, origin, error: SAVE_FAILED };
        if (origins.length >= MAX_ORIGINS) return { approved: false, origin, error: 'Too many approved addresses. Remove one first.' };
        // One question at a time, so a page cannot stack dialogs until a stray click lands.
        if (asking) return { approved: false, origin, error: 'Another address is waiting for your answer.' };
        asking = true;
        try {
            if (!(await ask(origin))) return { approved: false, origin };
        } finally {
            asking = false;
        }
        return save([...origins, origin])
            ? { approved: true, origin }
            : { approved: false, origin, error: SAVE_FAILED };
    }

    return {
        list: () => [...origins],
        isApproved: (origin) => origins.includes(origin),
        approve,
        /** Unlike approve, removal takes effect at once even when it cannot be saved. */
        remove(origin) {
            const next = origins.filter((entry) => entry !== origin);
            if (next.length !== origins.length && !save(next)) origins = next;
            return [...origins];
        },
    };
}

function registerCustomOriginHandlers({ ipcMain, isTrusted, customOrigins }) {
    ipcMain.handle('custom-origins-list', (event) => (isTrusted(event) ? customOrigins.list() : []));
    ipcMain.handle('custom-origins-approve', (event, url) => (
        isTrusted(event) ? customOrigins.approve(url) : { approved: false, error: 'Untrusted sender' }
    ));
    ipcMain.handle('custom-origins-remove', (event, origin) => (isTrusted(event) ? customOrigins.remove(origin) : []));
}

module.exports = { createCustomOrigins, registerCustomOriginHandlers, cleanOrigins, MAX_ORIGINS };
