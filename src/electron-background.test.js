/** Keep running in the background: when closing hides the window, the tray icon, start at sign-in. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { createBackgroundMode } from '../electron/background.js';

const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });

function setup({ settings, enabled = true, isPackaged = true, platform = 'win32', argv = [], brokenTray = false } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimdb-bg-'));
    dirs.push(dir);
    if (settings) fs.writeFileSync(path.join(dir, 'background.json'), JSON.stringify(settings));
    const trays = [];
    class FakeTray extends EventEmitter {
        constructor() {
            super();
            if (brokenTray) throw new Error('no tray');
            Object.assign(this, { setToolTip: vi.fn(), setContextMenu: vi.fn((menu) => { this.menu = menu; }), destroy: vi.fn() });
            trays.push(this);
        }
    }
    const notes = [];
    class FakeNotification {
        static isSupported() { return true; }
        constructor(options) { notes.push(options); }
        show() {}
    }
    const agents = {
        enabled, paused: false,
        isEnabled: () => agents.enabled, isPaused: () => agents.paused,
        pause: vi.fn(async () => { agents.paused = true; }), resume: vi.fn(async () => { agents.paused = false; }),
    };
    const app = Object.assign(new EventEmitter(), {
        isPackaged, getPath: () => dir, quit: vi.fn(), setLoginItemSettings: vi.fn(), getLoginItemSettings: () => ({ wasOpenedAtLogin: true }),
    });
    const win = Object.assign(new EventEmitter(), {
        hide: vi.fn(), isDestroyed: () => false, isVisible: () => true, webContents: { setBackgroundThrottling: vi.fn() },
    });
    const showWindow = vi.fn();
    const background = createBackgroundMode({
        app, Tray: FakeTray, Menu: { buildFromTemplate: (items) => items }, Notification: FakeNotification,
        platform, argv, getMainWindow: () => win, showWindow, getAgents: () => agents,
    });
    background.watchWindow(win);
    background.refreshTray();
    const close = () => { const event = { preventDefault: vi.fn() }; win.emit('close', event); return event.preventDefault.mock.calls.length > 0; };
    return { agents, app, background, close, dir, notes, showWindow, trays, win };
}
const on = { keepRunning: true };

describe('closing the window', () => {
    it('closes for real by default, and has no tray icon', () => {
        const { close, trays } = setup();
        expect(close()).toBe(false);
        expect(trays).toHaveLength(0);
    });

    it('hides the window when switched on, keeps the page awake, and says so once', () => {
        const { background, close, notes, win } = setup();
        background.update({ keepRunning: true });
        expect(close()).toBe(true);
        expect(win.hide).toHaveBeenCalled();
        expect(win.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(false);
        win.emit('show');
        expect(win.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(true);
        close();
        expect(notes).toHaveLength(1);
    });

    it('closes for real when Agent Access is off, or there is no tray icon to come back from', () => {
        expect(setup({ settings: on, enabled: false }).close()).toBe(false);
        vi.spyOn(console, 'error').mockImplementationOnce(() => {});
        expect(setup({ settings: on, brokenTray: true }).close()).toBe(false);
    });

    it('closes for real on quit, on an update and when Windows ends the session', () => {
        const quit = setup({ settings: on });
        quit.app.emit('before-quit');
        expect(quit.close()).toBe(false);
        const update = setup({ settings: on });
        update.background.allowClose(true);
        expect(update.close()).toBe(false);
        update.background.allowClose(false); // the install failed, the app goes on
        expect(update.close()).toBe(true);
        const session = setup({ settings: on });
        session.win.emit('session-end');
        expect(session.close()).toBe(false);
    });
});

describe('tray icon', () => {
    it('goes away when Agent Access is switched off', () => {
        const { agents, background, trays } = setup({ settings: on });
        agents.enabled = false;
        background.agentsChanged();
        expect(trays[0].destroy).toHaveBeenCalled();
        expect(background.hasTray()).toBe(false);
    });

    it('offers open, pause or resume, and quit, in the language of the app', async () => {
        const { agents, app, background, showWindow, trays } = setup({ settings: on });
        background.setLabels({ pause: 'Agenten pausieren', resume: 'Agenten fortsetzen', quit: 5 });
        const labels = () => trays[0].menu.filter(item => item.label).map(item => item.label);
        expect(labels()).toEqual(['Open AI Model DB', 'Agenten pausieren', 'Quit']);
        trays[0].menu[1].click();
        await vi.waitFor(() => expect(labels()[1]).toBe('Agenten fortsetzen'));
        trays[0].menu[1].click();
        await vi.waitFor(() => expect(agents.resume).toHaveBeenCalled());
        trays[0].menu[0].click();
        expect(showWindow).toHaveBeenCalled();
        trays[0].menu[3].click();
        expect(app.quit).toHaveBeenCalled();
    });
});

describe('start at sign-in', () => {
    it('registers a hidden start in the installed app, and removes it with the background mode', () => {
        const { app, background, dir } = setup({ settings: on });
        background.update({ startAtSignIn: true });
        expect(app.setLoginItemSettings).toHaveBeenLastCalledWith({ openAtLogin: true, args: ['--hidden'], name: 'AI Model DB' });
        expect(JSON.parse(fs.readFileSync(path.join(dir, 'background.json'), 'utf8'))).toMatchObject({ keepRunning: true, startAtSignIn: true });
        background.update({ keepRunning: false });
        expect(app.setLoginItemSettings).toHaveBeenLastCalledWith(expect.objectContaining({ openAtLogin: false }));
    });

    it('never registers a development build', () => {
        const { app, background } = setup({ settings: on, isPackaged: false });
        background.update({ startAtSignIn: true });
        expect(app.setLoginItemSettings).not.toHaveBeenCalled();
        expect(background.status()).toEqual({ keepRunning: true, startAtSignIn: false, canStartAtSignIn: false });
    });

    it('starts hidden only when asked to by the system and the mode is on', () => {
        expect(setup({ settings: on, argv: ['app', '--hidden'] }).background.wantsHiddenStart()).toBe(true);
        expect(setup({ settings: on }).background.wantsHiddenStart()).toBe(false);
        expect(setup({ argv: ['app', '--hidden'] }).background.wantsHiddenStart()).toBe(false);
        expect(setup({ settings: on, platform: 'darwin' }).background.wantsHiddenStart()).toBe(true);
    });

    it('uses the same registry name as the uninstaller', () => {
        expect(fs.readFileSync(path.resolve(__dirname, '../build/installer.nsh'), 'utf8')).toContain('CurrentVersion\\Run" "AI Model DB"');
    });
});
