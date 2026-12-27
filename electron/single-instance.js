/**
 * One running copy per profile. Two copies share the same IndexedDB files, and the second
 * cannot open them: it falls back to localStorage and shows an empty database.
 *
 * Returns false when another copy holds the lock. The caller must then create no window and
 * open no store. The first copy brings its own window forward instead.
 */
function claimSingleInstance({ app, onSecondLaunch }) {
    if (!app.requestSingleInstanceLock()) {
        console.log('[App] Already running. Focusing the open window instead.');
        app.quit();
        return false;
    }
    app.on('second-instance', onSecondLaunch);
    return true;
}

/** Brings a window forward, also when it is minimised. */
function focusWindow(win) {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}

module.exports = { claimSingleInstance, focusWindow };
