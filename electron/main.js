const { app, BrowserWindow, ipcMain, session, shell, dialog, safeStorage, screen, Menu, MenuItem, Tray, Notification } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');
const { pathToFileURL } = require('url');
const { validateExternalUrl, validateImageUrl, isTrustedSenderUrl } = require('./security');
const { registerProxyHandlers } = require('./ipc-proxy');
const { createCustomOrigins, registerCustomOriginHandlers } = require('./custom-origins');
const { installPermissionHandlers } = require('./permissions');
const { claimSingleInstance, focusWindow } = require('./single-instance');
const { createUpdateController } = require('./updates');
const { translateText } = require('./translate');
const { registerMcpServer } = require('./mcp');
const { createSecrets, registerSecretHandlers } = require('./secrets');
const { createBackgroundMode, registerBackgroundHandlers } = require('./background');
const { createAppLog } = require('./app-log');
const { createCrashGuard, logMainProcessErrors } = require('./crash-guard');
const { createWindowState, FILE_NAME: WINDOW_FILE, MIN_SIZE } = require('./window-state');

// Longest we wait for the renderer to report it has mounted before showing the window anyway.
const RENDERER_READY_TIMEOUT_MS = 6000;

// Keep a global reference of the window object
let mainWindow = null;
let splashWindow = null;
let revealState = null;
// Size and place of the window from the last time (electron/window-state.js).
let windowState = null;
// Local MCP server for agents (electron/mcp). Off until the user enables it.
let mcpServer = null;
// Tray icon and hiding instead of closing (electron/background.js). Set when the app is ready.
let background = null;
// Started at sign-in: everything loads, but no window opens until the user asks for it.
let quietStart = false;

// Packaging alone decides dev mode. An installed app must never honour
// NODE_ENV=development: it would load http://localhost:5173 and give whatever
// is listening there the privileged IPC (key decryption, proxy).
const isDev = !app.isPackaged;

// Before anything opens the profile: a second copy would show an empty database.
const isFirstInstance = claimSingleInstance({
    app,
    onSecondLaunch: showMainWindow,
});

/** Opens the window or brings it forward, also from the tray or after a hidden start. */
function showMainWindow() {
    quietStart = false;
    if (!mainWindow) {
        if (app.isReady()) createWindow();
    } else if (!revealState || revealState.shown) {
        focusWindow(mainWindow);
    } else if (revealState.ready) {
        revealMainWindow();
    } else {
        focusWindow(splashWindow); // still loading; the main window follows by itself
    }
}

// What went wrong, in a file on this computer only. A second copy quits at once and writes nothing.
const log = createAppLog({ dir: app.getPath('logs'), home: app.getPath('home') });
if (isFirstInstance) {
    log.captureConsole(console);
    logMainProcessErrors({ process, log });
    log.write('info', `[App] Start ${app.getVersion()} on ${process.platform} ${process.arch}`);
}
const crashGuard = createCrashGuard({ app, dialog, log });

autoUpdater.logger = isDev ? console : log.logger;
const updates = createUpdateController({
    autoUpdater,
    isDev,
    platform: process.platform,
    send: sendStatusToWindow,
    // On Linux the updater starts the new version before this one has quit, so the lock must
    // be free by then or the new copy would quit at once.
    beforeInstall: () => {
        if (background) background.allowClose(true);
        app.releaseSingleInstanceLock();
    },
    installFailed: () => {
        if (background) background.allowClose(false);
        app.requestSingleInstanceLock();
    },
});

function createSplashWindow() {
    splashWindow = new BrowserWindow({
        width: 400,
        height: 300,
        frame: false,
        transparent: false,
        resizable: false,
        center: true,
        backgroundColor: '#0a0a0b',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        },
        skipTaskbar: true,
        alwaysOnTop: true,
    });

    splashWindow.loadFile(path.join(__dirname, 'splash.html'));

    // Inject version number dynamically
    splashWindow.webContents.on('did-finish-load', () => {
        const version = app.getVersion();
        splashWindow.webContents.executeJavaScript(`
            const versionEl = document.querySelector('.version');
            if (versionEl) {
                versionEl.textContent = 'v${version}';
            }
        `);
    });

    splashWindow.on('closed', () => {
        splashWindow = null;
    });
}

function revealMainWindow(force = false) {
    const state = revealState;
    if (!state || state.shown || !mainWindow || mainWindow.isDestroyed()) return;
    if (force || (state.painted && state.mounted)) state.ready = true;
    if (!state.ready) return;
    clearTimeout(state.timer);
    if (quietStart) {
        updates.scheduleBackgroundCheck();
        return;
    }
    state.shown = true;
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    if (windowState.isMaximised()) mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
    updates.scheduleBackgroundCheck();
}

function createWindow() {
    // Create the browser window with themed title bar
    windowState = windowState || createWindowState({ file: path.join(app.getPath('userData'), WINDOW_FILE), screen });
    mainWindow = new BrowserWindow({
        ...windowState.bounds(),
        minWidth: MIN_SIZE.width,
        minHeight: MIN_SIZE.height,
        title: 'AI Model DB',
        icon: path.join(__dirname, '../public/favicon.svg'),
        backgroundColor: '#0a0a0b',
        show: false, // Don't show until ready
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            preload: path.join(__dirname, 'preload.js'),
        },
        // Use hidden title bar with NO overlay to allow custom controls
        titleBarStyle: 'hidden',
        titleBarOverlay: false,
        autoHideMenuBar: true,
        trafficLightPosition: { x: -100, y: -100 }, // Push traffic lights off-screen just in case
    });

    // Hide traffic lights on macOS to use custom controls
    if (process.platform === 'darwin') {
        mainWindow.setWindowButtonVisibility(false);
    }

    // Context Menu Handler
    mainWindow.webContents.on('context-menu', (event, params) => {
        const menu = new Menu();

        // Add Save Image option if right-clicked on an image
        if (params.mediaType === 'image') {
            menu.append(new MenuItem({
                label: 'Save Image As...',
                click: () => {
                    try {
                        const safeUrl = validateImageUrl(params.srcURL);
                        mainWindow.webContents.downloadURL(safeUrl);
                    } catch (err) {
                        console.error('[ContextMenu] Blocked download of invalid image URL:', err.message);
                        dialog.showErrorBox('Download Blocked', 'The image URL is invalid or unsafe.');
                    }
                }
            }));
            menu.append(new MenuItem({ type: 'separator' }));
        }

        // Standard Text Editing Actions
        if (params.isEditable) {
            menu.append(new MenuItem({ role: 'undo' }));
            menu.append(new MenuItem({ role: 'redo' }));
            menu.append(new MenuItem({ type: 'separator' }));
            menu.append(new MenuItem({ role: 'cut' }));
            menu.append(new MenuItem({ role: 'copy' }));
            menu.append(new MenuItem({ role: 'paste' }));
            menu.append(new MenuItem({ role: 'selectAll' }));
        } else {
            // Allow copy if text is selected
            if (params.selectionText) {
                menu.append(new MenuItem({ role: 'copy' }));
            }
        }

        // DevTools (only in dev or if explicitly requested)
        if (isDev) {
            menu.append(new MenuItem({ type: 'separator' }));
            menu.append(new MenuItem({
                label: 'Inspect Element',
                click: () => mainWindow.webContents.inspectElement(params.x, params.y)
            }));
        }

        if (menu.items.length > 0) {
            menu.popup(mainWindow, params.x, params.y);
        }
    });

    // Load the app
    if (isDev) {
        // In development, load from Vite dev server
        mainWindow.loadURL('http://localhost:5173');
        // Open DevTools in development
        mainWindow.webContents.openDevTools();
    } else {
        // In production, load from built files
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    // Show the window once Chromium has painted AND the renderer reports React has
    // mounted, so the user never sees an empty page. A timeout covers a renderer
    // that never reports (crash, script error).
    revealState = { painted: false, mounted: false, ready: false, shown: false, timer: null };
    revealState.timer = setTimeout(() => revealMainWindow(true), RENDERER_READY_TIMEOUT_MS);
    mainWindow.once('ready-to-show', () => {
        revealState.painted = true;
        revealMainWindow();
    });

    // Handle external links - open in default browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        const safeUrl = validateExternalUrl(url);
        if (safeUrl) shell.openExternal(safeUrl);
        return { action: 'deny' };
    });

    // Handle link clicks that should open externally
    // The app window never navigates away from its own page; anything else opens externally.
    const appPage = isDev ? 'http://localhost:5173/' : pathToFileURL(path.join(__dirname, '../dist/index.html')).toString();
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (url.split('#')[0] === appPage.split('#')[0]) return;
        event.preventDefault();
        const safeUrl = validateExternalUrl(url);
        if (safeUrl) shell.openExternal(safeUrl);
    });

    log.watchPage(mainWindow.webContents);
    crashGuard.watchWindow(mainWindow);
    windowState.watch(mainWindow);
    if (background) background.watchWindow(mainWindow);
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// Window Controls IPC
ipcMain.on('window-minimize', (event) => {
    if (!isTrusted(event)) return;
    if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', (event) => {
    if (!isTrusted(event)) return;
    if (mainWindow) {
        if (mainWindow.isMaximized()) {
            mainWindow.unmaximize();
        } else {
            mainWindow.maximize();
        }
    }
});

ipcMain.on('window-close', (event) => {
    if (!isTrusted(event)) return;
    if (mainWindow) mainWindow.close();
});

function sendStatusToWindow(status, data = {}) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-status', { status, ...data });
    }
}

// This method will be called when Electron has finished initialization
if (isFirstInstance) app.whenReady().then(() => {
    installPermissionHandlers(session.defaultSession, { getMainWindow: () => mainWindow, isDev });
    const customOrigins = createCustomOrigins({ app, dialog, getMainWindow: () => mainWindow });
    registerCustomOriginHandlers({ ipcMain, isTrusted, customOrigins });
    registerProxyHandlers({
        ipcMain, isDev, isApprovedOrigin: customOrigins.isApproved,
        userAgent: `AIModelDB/${app.getVersion()} (+https://github.com/Jeremy8776/AIModelDB)`,
    });

    const secrets = createSecrets(safeStorage);
    registerSecretHandlers({ ipcMain, isTrusted, secrets });

    background = createBackgroundMode({
        app, Tray, Menu, Notification, platform: process.platform, argv: process.argv,
        getMainWindow: () => mainWindow, showWindow: showMainWindow, getAgents: () => mcpServer,
    });
    registerBackgroundHandlers({ ipcMain, isTrusted, background });
    quietStart = background.wantsHiddenStart();

    // Show splash in production, skip in dev for faster iteration
    if (!isDev && !quietStart) {
        createSplashWindow();
    }

    createWindow();
    // After the window exists, so an agent's first call does not meet "window
    // not open". A failure here must not stop the app from opening.
    try {
        mcpServer = registerMcpServer({ app, ipcMain, secrets, dialog, getMainWindow: () => mainWindow, isTrusted, onChange: () => background.agentsChanged() });
    } catch (error) {
        console.error('[MCP] Could not set up the local MCP server:', error);
    }
    background.refreshTray();
    if (quietStart) {
        // Without agents to serve, or a tray icon to open it from, a hidden app is no use.
        if (background.hasTray()) background.keepAwake(mainWindow, true);
        else showMainWindow();
    }

    // On macOS, a click on the dock icon opens the window again, or shows it when it is hidden.
    app.on('activate', showMainWindow);
});

app.on('will-quit', () => {
    if (mcpServer) mcpServer.stop();
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// IPC handlers for renderer process communication
ipcMain.handle('get-app-version', () => {
    return app.getVersion();
});

ipcMain.handle('get-platform', () => {
    return process.platform;
});

// For "Report a problem": what the user would have to look up.
ipcMain.handle('get-system-info', () => ({
    platform: process.platform, version: process.getSystemVersion(), arch: process.arch,
}));

ipcMain.on('open-log-folder', (event) => {
    if (isTrusted(event)) shell.openPath(log.dir);
});

// The same message as the tray texts (background.js). Each side takes the texts it knows.
ipcMain.on('background-labels', (event, labels) => {
    if (isTrusted(event)) crashGuard.setLabels(labels);
});

// Privileged IPC is only for our own page (never a navigated-away frame).
const isTrusted = (event) => isTrustedSenderUrl(event.senderFrame && event.senderFrame.url, { isDev });

// Renderer reports React has mounted; this is what reveals the main window.
ipcMain.on('renderer-ready', (event) => {
    if (mainWindow && event.sender === mainWindow.webContents && revealState) {
        revealState.mounted = true;
        revealMainWindow();
        updates.replay();
    }
});

// Handle opening external URLs
ipcMain.on('open-external', (event, url) => {
    if (!isTrusted(event)) return;
    const safeUrl = validateExternalUrl(url);
    if (safeUrl) shell.openExternal(safeUrl);
});

// Handle update check request from renderer
ipcMain.on('check-for-updates', (event) => {
    if (!isTrusted(event)) return;
    updates.check();
});

// Handle install update request
ipcMain.on('install-update', (event) => {
    if (!isTrusted(event)) return;
    updates.install();
});

// Handle download update request
ipcMain.on('download-update', (event) => {
    if (!isTrusted(event)) return;
    updates.download();
});

// Handle translation request from renderer. The text goes to Google Translate,
// so cap its size and accept only a plain language code.
const MAX_TRANSLATE_CHARS = 5000;
ipcMain.handle('translate-text', async (event, text, targetLang = 'en') => {
    if (!isTrusted(event)) return { text: null, error: 'Untrusted sender' };
    if (typeof text !== 'string' || text.length === 0 || text.length > MAX_TRANSLATE_CHARS) {
        return { text: null, error: 'Invalid text' };
    }
    if (typeof targetLang !== 'string' || !/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/.test(targetLang)) {
        return { text: null, error: 'Invalid language' };
    }
    try {
        return { text: await translateText(text, targetLang), error: null };
    } catch (error) {
        console.error('Translation error:', error);
        return { text: null, error: error.message };
    }
});
