// Opens the real app interface for the README pictures: Vite serves the code, and a hidden Microsoft Edge shows it.
//
// Nothing here can reach the installed app. The browser profile is empty each time, and window.electronAPI is a
// small stand-in for the desktop shell: web requests go through the app's own proxy (electron/ipc-proxy.js), and
// there is no agent server, no key store and no updater.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = Number(process.env.README_ART_PORT) || 5187;
/** Working files. node_modules is not in git. */
export const CACHE = fileURLToPath(new URL('../../node_modules/.cache/readme-art/', import.meta.url));
const RECORDS = `${CACHE}records.json`;

export const loadRecords = () => {
    try {
        return JSON.parse(readFileSync(RECORDS, 'utf8'));
    } catch {
        throw new Error('No records yet. Run first: node docs/art/records.mjs');
    }
};
export const saveRecords = (records) => {
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(RECORDS, JSON.stringify(records));
};

/** The app's own proxy handlers, without Electron around them. */
function proxyHandlers() {
    const { registerProxyHandlers } = require('../../electron/ipc-proxy.js');
    const handlers = new Map();
    registerProxyHandlers({ ipcMain: { handle: (name, handler) => handlers.set(name, handler) }, isDev: false });
    const event = { senderFrame: { url: 'file:///' } };
    return (name, ...args) => handlers.get(name)(event, ...args);
}

/** Runs in the page before the app starts. */
function standIn({ platformVersion }) {
    const nothing = async () => null;
    const agent = { call: null, results: [] };
    window.readmeAgent = agent;
    window.electronAPI = {
        isElectron: true,
        getAppVersion: async () => platformVersion,
        getPlatform: async () => 'win32',
        openExternal() {}, checkForUpdates() {}, downloadUpdate() {}, installUpdate() {},
        onUpdateStatus: () => () => {},
        signalReady() {}, minimize() {}, maximize() {}, close() {},
        encryptString: nothing, decryptString: nothing,
        listCustomOrigins: async () => [],
        proxyRequest: (request) => window.readmeShell('proxy-request', request),
        proxyCancel: (id) => window.readmeShell('proxy-cancel', id),
        proxyImage: (url) => window.readmeShell('proxy-image', url),
        proxyImportUrl: async () => ({ success: false }),
        translateText: (text, language) => window.readmeShell('translate-text', text, language),
        mcp: {
            ...Object.fromEntries(['getStatus', 'setEnabled', 'setPort', 'regenerateToken', 'revokeSso', 'listAgents', 'connectAgent',
                'disconnectAgent', 'setWriteMode', 'setClientAccess', 'revokeClient', 'setOutput'].map(name => [name, nothing])),
            onToolCall: (callback) => { agent.call = callback; return () => {}; },
            sendToolResult: (result) => agent.results.push(result),
        },
    };
}

/** Writes the lists where the app keeps them. The app has made both databases by now. */
async function store({ models, servers, skills, synced }) {
    const open = (name) => new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    const done = (transaction) => new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
    });
    const first = (await open('aiModelDB')).transaction(['models', 'metadata'], 'readwrite');
    models.forEach(model => first.objectStore('models').put(model));
    if (synced) first.objectStore('metadata').put({ key: 'lastSync', value: synced, updatedAt: synced });
    await done(first);
    const second = (await open('aiModelDBEntities')).transaction(['lists'], 'readwrite');
    const savedAt = new Date().toISOString();
    second.objectStore('lists').put({ key: 'aiModelDB_mcpServers', value: servers, savedAt });
    second.objectStore('lists').put({ key: 'aiModelDB_skills', value: skills, savedAt });
    await done(second);
}

/**
 * The app with these records in it. `settings` is added to the saved settings, `scale` is the pixel density.
 * Call close() at the end.
 */
export async function openApp(records, { width = 1280, height = 760, scale = 2, settings = {} } = {}) {
    const server = await createServer({
        root: ROOT, configFile: `${ROOT}vite.config.mts`, logLevel: 'error',
        // The packages can be in a parent folder, when this is a git worktree.
        server: { port: PORT, strictPort: true, open: false, hmr: false, watch: null, fs: { strict: false } },
    });
    await server.listen();
    const browser = await chromium.launch({ channel: 'msedge' });
    const close = async () => { await browser.close(); await server.close(); };
    try {
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'en-GB', colorScheme: 'dark', reducedMotion: 'reduce' });
        // The clock in the pictures stands five minutes after the sync, whenever they are made.
        if (records.synced) await context.clock.setFixedTime(Date.parse(records.synced) + 5 * 60_000);
        const page = await context.newPage();
        const proxy = proxyHandlers();
        const { translateText } = require('../../electron/translate.js');
        await page.exposeFunction('readmeShell', async (name, ...args) => {
            if (name !== 'translate-text') return proxy(name, ...args);
            return translateText(...args).then(text => ({ text, error: null }), error => ({ text: null, error: error.message }));
        });
        await page.addInitScript(standIn, { platformVersion: require('../../package.json').version });
        const url = `http://localhost:${PORT}/`;
        await page.goto(url);
        await page.getByRole('heading', { name: 'Welcome to AI Model Database' }).waitFor({ timeout: 60_000 });
        await page.evaluate(store, records);
        // An older config version opens the setup wizard over the page.
        await page.evaluate(stored => localStorage.setItem('aiModelDB_settings', JSON.stringify(stored)), { configVersion: 2, ...settings });
        await page.goto('about:blank');
        await page.goto(url);
        await page.locator('[data-index]').first().waitFor({ timeout: 60_000 });
        return { page, close };
    } catch (error) {
        await close();
        throw error;
    }
}
