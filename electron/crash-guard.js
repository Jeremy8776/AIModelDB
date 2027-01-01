/**
 * Gets the window back after its page process died, and writes down what happened.
 *
 * Invariants:
 *  - The first crashes reload the page without a question: the data is on disk, and agents may
 *    be using a hidden window. After MAX_CRASHES within CRASH_WINDOW_MS the user is asked, so a
 *    page that always crashes cannot reload for ever.
 *  - A page that does not answer is only logged. A long import looks the same, and a reload
 *    would stop it half way.
 *  - Nothing is reloaded while the app quits.
 */
const { mergeLabels } = require('./background');

const MAX_CRASHES = 3;
const CRASH_WINDOW_MS = 10 * 60 * 1000;

/** English until the renderer has sent its texts. A page that never loaded cannot send them. */
const DEFAULT_LABELS = {
    crashTitle: 'AI Model DB keeps stopping',
    crashBody: 'The app stopped several times in a few minutes. Your saved data is still on this computer. You can load the app again or quit it.',
    crashReload: 'Load again',
    quit: 'Quit',
};

function createCrashGuard({ app, dialog, log, now = Date.now }) {
    let labels = { ...DEFAULT_LABELS };
    let crashes = [];
    let quitting = false;
    let asking = false;

    app.on('before-quit', () => { quitting = true; });
    app.on('child-process-gone', (_event, details) => {
        if (details.reason !== 'clean-exit') log.write('error', '[Crash] Helper process gone:', details.type, details.reason, details.exitCode);
    });

    function reload(win) {
        // Not inside the event: Chromium is still taking the old process down.
        setImmediate(() => { if (!quitting && !win.isDestroyed()) win.webContents.reload(); });
    }

    async function ask(win) {
        if (asking) return;
        asking = true;
        try {
            const options = {
                type: 'error', buttons: [labels.crashReload, labels.quit], defaultId: 0, cancelId: 0, noLink: true,
                title: 'AI Model DB', message: labels.crashTitle, detail: labels.crashBody,
            };
            // A hidden window cannot carry a dialog.
            const { response } = await (win.isVisible() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
            crashes = [];
            if (response === 1) app.quit();
            else reload(win);
        } finally {
            asking = false;
        }
    }

    return {
        watchWindow(win) {
            win.webContents.on('render-process-gone', (_event, details) => {
                if (quitting || details.reason === 'clean-exit') return;
                log.write('error', '[Crash] Page process gone:', details.reason, details.exitCode);
                const time = now();
                crashes = [...crashes.filter((at) => time - at < CRASH_WINDOW_MS), time];
                if (crashes.length < MAX_CRASHES) reload(win);
                else ask(win).catch((error) => log.write('error', '[Crash] Could not ask:', error));
            });
            win.on('unresponsive', () => log.write('warn', '[Crash] The window does not answer'));
            win.on('responsive', () => log.write('info', '[Crash] The window answers again'));
        },
        setLabels(next) { labels = mergeLabels(labels, next); },
    };
}

/** Errors of the main process itself. Both only log; what Electron does with the error stays the same. */
function logMainProcessErrors({ process, log }) {
    process.on('uncaughtExceptionMonitor', (error, origin) => log.write('error', `[Main] ${origin}:`, error));
    process.on('unhandledRejection', (reason) => console.error('[Main] Unhandled rejection:', reason));
}

module.exports = { createCrashGuard, logMainProcessErrors, MAX_CRASHES, CRASH_WINDOW_MS };
