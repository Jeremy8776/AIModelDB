/**
 * "Keep running in the background": closing the window hides it, so connected agents keep
 * their database. The renderer holds the data, so the hidden window stays loaded.
 *
 * Invariants:
 *  - Off until the user switches it on, and active only while Agent Access is on: without
 *    agents there is no reason to stay.
 *  - The window is hidden only when a tray icon exists. Otherwise the app would be out of reach.
 *  - Quit, an update and the end of the Windows session always close the app for real.
 *  - Start at sign-in is offered in the installed app only. In development it would register
 *    the bare Electron program.
 */
const path = require('path');
const { readJsonStore, writeJsonStore } = require('./json-store');

const FILE_NAME = 'background.json';
const HIDDEN_ARG = '--hidden';
/** Also named in build/installer.nsh, which removes the entry on uninstall. */
const LOGIN_ITEM_NAME = 'AI Model DB';
const MAX_LABEL = 300;

/** English until the renderer sends the texts in the language of the app. */
const DEFAULT_LABELS = {
    open: 'Open AI Model DB',
    pause: 'Pause agents',
    resume: 'Resume agents',
    quit: 'Quit',
    hiddenTitle: 'AI Model DB is still running',
    hiddenBody: 'Your agents can still use the database. Open or quit the app from its tray icon.',
};

/** Takes the texts we know from what the renderer sent, and keeps the others as they are. */
function mergeLabels(labels, next) {
    const merged = { ...labels };
    if (!next || typeof next !== 'object') return merged;
    for (const key of Object.keys(labels)) {
        if (typeof next[key] === 'string' && next[key].trim()) merged[key] = next[key].slice(0, MAX_LABEL);
    }
    return merged;
}

/**
 * @param {{ app: object, Tray: Function, Menu: object, Notification?: Function, platform: string, argv: string[],
 *   getMainWindow: () => object | null, showWindow: () => void,
 *   getAgents: () => { isEnabled: () => boolean, isPaused: () => boolean, pause: () => Promise<void>, resume: () => Promise<void> } | null }} deps
 */
function createBackgroundMode({ app, Tray, Menu, Notification, platform, argv, getMainWindow, showWindow, getAgents }) {
    const file = path.join(app.getPath('userData'), FILE_NAME);
    const stored = readJsonStore(file);
    const settings = {
        keepRunning: stored.value.keepRunning === true,
        startAtSignIn: stored.value.startAtSignIn === true,
        /** The user has been told once that closing only hides the window. */
        told: stored.value.told === true,
    };
    const canStartAtSignIn = app.isPackaged && (platform === 'win32' || platform === 'darwin');
    let labels = { ...DEFAULT_LABELS };
    let tray = null;
    let quitting = false;

    const active = () => {
        const agents = getAgents();
        return settings.keepRunning && Boolean(agents && agents.isEnabled());
    };

    function save() {
        if (stored.status === 'blocked') return;
        try { writeJsonStore(file, settings); } catch (error) { console.error('[Background] Could not save the settings:', error.message); }
    }

    function buildMenu() {
        const agents = getAgents();
        const paused = Boolean(agents && agents.isPaused());
        return Menu.buildFromTemplate([
            { label: labels.open, click: showWindow },
            { label: paused ? labels.resume : labels.pause, click: () => { (paused ? agents.resume() : agents.pause()).then(refreshTray, refreshTray); } },
            { type: 'separator' },
            { label: labels.quit, click: () => app.quit() },
        ]);
    }

    /** Makes the tray icon match the settings. Call after anything it shows has changed. */
    function refreshTray() {
        if (!active()) {
            if (tray) tray.destroy();
            tray = null;
            return;
        }
        if (!tray) {
            try {
                tray = new Tray(path.join(__dirname, 'tray.png'));
            } catch (error) {
                console.error('[Background] No tray icon, so closing the window quits the app:', error.message);
                return;
            }
            tray.setToolTip('AI Model DB');
            if (platform !== 'darwin') tray.on('click', showWindow); // on macOS a click opens the menu
        }
        tray.setContextMenu(buildMenu());
    }

    function syncLoginItem() {
        if (!canStartAtSignIn) return;
        const openAtLogin = active() && settings.startAtSignIn;
        app.setLoginItemSettings(platform === 'win32' ? { openAtLogin, args: [HIDDEN_ARG], name: LOGIN_ITEM_NAME } : { openAtLogin });
    }

    /** A hidden page is slowed down after a while, and agents would wait for their answers. */
    function keepAwake(win, on) {
        win.webContents.setBackgroundThrottling(!on);
    }

    function tellOnce() {
        if (settings.told || !Notification || !Notification.isSupported()) return;
        settings.told = true;
        save();
        new Notification({ title: labels.hiddenTitle, body: labels.hiddenBody }).show();
    }

    app.on('before-quit', () => { quitting = true; });

    function watchWindow(win) {
        win.on('session-end', () => { quitting = true; });
        win.on('show', () => keepAwake(win, false));
        win.on('close', (event) => {
            if (quitting || !active() || !tray) return;
            event.preventDefault();
            win.hide();
            keepAwake(win, true);
            tellOnce();
        });
    }

    const openedAtSignIn = () => argv.includes(HIDDEN_ARG) || (platform === 'darwin' && app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin === true);

    return {
        active,
        hasTray: () => tray !== null,
        watchWindow,
        keepAwake,
        /** Agent Access was switched, paused or resumed. */
        agentsChanged() { refreshTray(); syncLoginItem(); },
        refreshTray,
        /** Started by the system at sign-in, so no window should open. */
        wantsHiddenStart: () => settings.keepRunning && openedAtSignIn(),
        /** An install closes the windows before 'before-quit' on some systems. */
        allowClose(value) { quitting = value; },
        status: () => ({ keepRunning: settings.keepRunning, startAtSignIn: settings.startAtSignIn, canStartAtSignIn }),
        update(patch) {
            if (patch && typeof patch.keepRunning === 'boolean') settings.keepRunning = patch.keepRunning;
            if (patch && typeof patch.startAtSignIn === 'boolean') settings.startAtSignIn = patch.startAtSignIn && canStartAtSignIn;
            save();
            refreshTray();
            syncLoginItem();
            const win = getMainWindow();
            if (win && !win.isDestroyed() && !active() && !win.isVisible()) showWindow();
        },
        setLabels(next) {
            labels = mergeLabels(labels, next);
            refreshTray();
        },
    };
}

function registerBackgroundHandlers({ ipcMain, isTrusted, background }) {
    ipcMain.handle('background-get', (event) => (isTrusted(event) ? background.status() : null));
    ipcMain.handle('background-set', (event, patch) => {
        if (!isTrusted(event)) return null;
        background.update(patch);
        return background.status();
    });
    ipcMain.on('background-labels', (event, labels) => { if (isTrusted(event)) background.setLabels(labels); });
}

module.exports = { createBackgroundMode, registerBackgroundHandlers, mergeLabels, HIDDEN_ARG, LOGIN_ITEM_NAME };
