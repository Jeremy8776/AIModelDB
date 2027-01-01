/**
 * electron/main.js and preload.js run against a fake `electron` module: start-up order, the
 * single-instance lock, permissions and links. The files use CommonJS require, which vi.mock
 * does not reach, so each is evaluated here with its own require.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createRequire } from 'module';
import { EventEmitter } from 'events';

const ROOT = path.resolve(__dirname, '..');
const nodeRequire = createRequire(path.join(ROOT, 'electron', 'main.js'));

function runFile(name, fakes) {
    const file = path.join(ROOT, 'electron', name);
    const require = (id) => (id in fakes ? fakes[id] : nodeRequire(id));
    const run = vm.runInThisContext(`(function (require, module, __dirname) {${fs.readFileSync(file, 'utf8')}\n})`, { filename: file });
    run(require, { exports: {} }, path.dirname(file));
}

function startApp({ gotLock = true, isPackaged = true, background = {}, maximised = false } = {}) {
    const windows = [];
    class FakeWindow extends EventEmitter {
        constructor(options) {
            super();
            this.options = options;
            this.state = { visible: false, minimized: false };
            this.webContents = Object.assign(new EventEmitter(), {
                getURL: () => 'file:///app/dist/index.html',
                setWindowOpenHandler: (fn) => { this.openHandler = fn; },
                send: vi.fn(), openDevTools: vi.fn(), executeJavaScript: vi.fn(),
            });
            Object.assign(this, {
                loadFile: vi.fn(), loadURL: vi.fn(), setWindowButtonVisibility: vi.fn(), focus: vi.fn(),
                show: vi.fn(() => { this.state.visible = true; }),
                restore: vi.fn(() => { this.state.minimized = false; }),
                close: vi.fn(() => { this.closed = true; this.emit('closed'); }),
                isDestroyed: () => Boolean(this.closed),
                isMinimized: () => this.state.minimized, isVisible: () => this.state.visible,
                maximize: vi.fn(), getNormalBounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
            });
            windows.push(this);
        }
    }
    FakeWindow.getAllWindows = () => windows;
    const app = Object.assign(new EventEmitter(), {
        isPackaged, quit: vi.fn(), isReady: () => true, getVersion: () => 'test', getPath: () => path.join(ROOT, 'no-such-folder'),
        requestSingleInstanceLock: vi.fn(() => gotLock), releaseSingleInstanceLock: vi.fn(), whenReady: () => Promise.resolve(),
    });
    const ipc = new Map();
    const session = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() };
    const shell = { openExternal: vi.fn() };
    const autoUpdater = Object.assign(new EventEmitter(), { checkForUpdates: vi.fn(async () => null) });
    runFile('main.js', {
        electron: {
            app, BrowserWindow: FakeWindow, shell, session: { defaultSession: session }, dialog: {}, safeStorage: {}, screen: {}, Menu: class {}, MenuItem: class {},
            ipcMain: { on: (name, fn) => ipc.set(name, fn), handle: (name, fn) => ipc.set(name, fn) },
        },
        'electron-updater': { autoUpdater },
        // The real one would write a file and take over console.warn and console.error for good.
        './app-log': { createAppLog: () => ({ dir: 'logs', write: vi.fn(), captureConsole: vi.fn(), watchPage: vi.fn(), logger: null }) },
        './crash-guard': { createCrashGuard: () => ({ watchWindow: vi.fn(), setLabels: vi.fn() }), logMainProcessErrors: vi.fn() },
        './window-state': { FILE_NAME: 'window.json', MIN_SIZE: {}, createWindowState: () => ({ bounds: () => ({ width: 1200, height: 800 }), isMaximised: () => maximised, watch: vi.fn() }) },
        './mcp': { registerMcpServer: vi.fn(() => ({ stop: vi.fn() })) },
        './background': {
            registerBackgroundHandlers: vi.fn(),
            createBackgroundMode: () => ({
                watchWindow: vi.fn(), refreshTray: vi.fn(), keepAwake: vi.fn(), agentsChanged: vi.fn(), allowClose: vi.fn(),
                wantsHiddenStart: () => false, hasTray: () => false, ...background,
            }),
        },
    });
    const main = () => windows.find((win) => win.options.title === 'AI Model DB');
    return { app, windows, ipc, session, shell, autoUpdater, main };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('single instance', () => {
    it('quits and opens nothing when another copy is running', async () => {
        const { app, windows, session } = startApp({ gotLock: false });
        await flush();
        expect(app.quit).toHaveBeenCalled();
        expect(windows).toHaveLength(0);
        expect(session.setPermissionRequestHandler).not.toHaveBeenCalled();
    });

    it('brings the open window forward on a second launch', async () => {
        const { app, ipc, main, windows } = startApp();
        await flush();
        const splash = windows.find((win) => win !== main());
        app.emit('second-instance');
        expect(splash.focus).toHaveBeenCalled(); // still loading: the empty main window stays hidden
        expect(main().show).not.toHaveBeenCalled();

        main().emit('ready-to-show');
        ipc.get('renderer-ready')({ sender: main().webContents });
        main().state.minimized = true;
        main().focus.mockClear();
        app.emit('second-instance');
        expect(main().restore).toHaveBeenCalled();
        expect(main().focus).toHaveBeenCalled();
        expect(windows).toHaveLength(2);
    });
});

describe('hidden start at sign-in', () => {
    const load = ({ main, ipc }) => {
        main().emit('ready-to-show');
        ipc.get('renderer-ready')({ sender: main().webContents });
    };

    it('loads the page without a splash or a window, and opens it on request', async () => {
        const started = startApp({ background: { wantsHiddenStart: () => true, hasTray: () => true } });
        await flush();
        expect(started.windows).toHaveLength(1);
        load(started);
        expect(started.main().show).not.toHaveBeenCalled();
        started.app.emit('second-instance');
        expect(started.main().show).toHaveBeenCalledTimes(1);
    });

    it('opens maximised when it was, and not before the window is asked for', async () => {
        const started = startApp({ maximised: true, background: { wantsHiddenStart: () => true, hasTray: () => true } });
        await flush();
        load(started);
        expect(started.main().maximize).not.toHaveBeenCalled(); // maximising would show it
        started.app.emit('second-instance');
        expect(started.main().maximize).toHaveBeenCalledTimes(1);
        expect(started.main().options).toMatchObject({ width: 1200, height: 800 });
    });

    it('opens normally when there is no tray icon to open it from', async () => {
        const started = startApp({ background: { wantsHiddenStart: () => true, hasTray: () => false } });
        await flush();
        load(started);
        expect(started.main().show).toHaveBeenCalled();
    });

    it('shows a hidden window again from the macOS dock', async () => {
        const started = startApp();
        await flush();
        load(started);
        started.main().show.mockClear();
        started.app.emit('activate');
        expect(started.main().show).toHaveBeenCalled();
        expect(started.windows).toHaveLength(2);
    });
});

describe('permissions', () => {
    async function handlers() {
        const started = startApp();
        await flush();
        const { session, main } = started;
        const request = session.setPermissionRequestHandler.mock.calls[0][0];
        const check = session.setPermissionCheckHandler.mock.calls[0][0];
        const both = (webContents, permission, details = { isMainFrame: true, requestingUrl: 'file:///app/dist/index.html' }) => {
            const callback = vi.fn();
            request(webContents, permission, callback, details);
            const asked = callback.mock.calls[0][0];
            expect(check(webContents, permission, 'file:///', details)).toBe(asked); // the two hooks agree
            return asked;
        };
        return { both, page: main().webContents, windows: started.windows };
    }

    it('lets the main page write to the clipboard and refuses everything else', async () => {
        const { both, page } = await handlers();
        expect(both(page, 'clipboard-sanitized-write')).toBe(true);
        for (const permission of ['clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'unknown']) {
            expect(both(page, permission), permission).toBe(false);
        }
    });

    it('refuses the clipboard to other windows, frames and pages', async () => {
        const { both, page, windows } = await handlers();
        expect(both(windows[0].webContents === page ? windows[1].webContents : windows[0].webContents, 'clipboard-sanitized-write')).toBe(false);
        expect(both(null, 'clipboard-sanitized-write')).toBe(false);
        expect(both(page, 'clipboard-sanitized-write', { isMainFrame: false, requestingUrl: 'file:///app/dist/index.html' })).toBe(false);
        expect(both(page, 'clipboard-sanitized-write', { isMainFrame: true, requestingUrl: 'https://evil.example/' })).toBe(false);
        page.getURL = () => 'https://evil.example/';
        expect(both(page, 'clipboard-sanitized-write')).toBe(false);
    });
});

describe('external links', () => {
    it('opens http and https links in the browser from every route, and no other scheme', async () => {
        const { ipc, main, shell } = startApp();
        await flush();
        const event = { senderFrame: { url: 'file:///app/dist/index.html' }, preventDefault: vi.fn() };
        for (const open of [
            (url) => ipc.get('open-external')(event, url),
            (url) => expect(main().openHandler({ url })).toEqual({ action: 'deny' }),
            (url) => main().webContents.emit('will-navigate', event, url),
        ]) {
            shell.openExternal.mockClear();
            for (const url of ['http://example.org/', 'https://example.org/', 'javascript:alert(1)', 'file:///C:/x.exe', 'ms-settings:']) open(url);
            expect(shell.openExternal.mock.calls.map(([url]) => url)).toEqual(['http://example.org/', 'https://example.org/']);
        }
    });
});

describe('preload update events', () => {
    it('unsubscribes one listener and leaves the others', () => {
        const ipcRenderer = Object.assign(new EventEmitter(), { invoke: vi.fn(), send: vi.fn() });
        let api;
        runFile('preload.js', { electron: { ipcRenderer, contextBridge: { exposeInMainWorld: (_name, value) => { api = value; } } } });
        const banner = vi.fn();
        const settings = vi.fn();
        api.onUpdateStatus(banner);
        const leaveSettings = api.onUpdateStatus(settings);
        leaveSettings();
        ipcRenderer.emit('update-status', {}, { status: 'update-downloaded' });
        expect(banner).toHaveBeenCalledWith({ status: 'update-downloaded' });
        expect(settings).not.toHaveBeenCalled();
    });
});
