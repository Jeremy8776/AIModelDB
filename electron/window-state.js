/**
 * Opens the window with the size, the place and the maximised state it had last time.
 *
 * Invariants:
 *  - What is kept is the normal size, also while the window is maximised, so that "restore"
 *    brings back the old size.
 *  - The maximised state follows the window's own events and is not read from the window: one
 *    that was never shown (start at sign-in) is not maximised yet and would save the wrong answer.
 *  - A saved place is used only when its title bar is on a screen that is connected now.
 *  - The window never starts larger than the screen it opens on.
 * Call it only after the app is ready: `screen` does not work before that.
 */
const { readJsonStore, writeJsonStore } = require('./json-store');

const FILE_NAME = 'window.json';
const DEFAULT_SIZE = { width: 1662, height: 1070 };
const MIN_SIZE = { width: 1000, height: 700 };
const SAVE_DELAY_MS = 500;
/** How much of the title bar must be on a screen, so that the user can grab it. */
const TITLE_BAR = { height: 40, visibleWidth: 120, visibleHeight: 20 };

const overlap = (startA, lengthA, startB, lengthB) => Math.min(startA + lengthA, startB + lengthB) - Math.max(startA, startB);

function createWindowState({ file, screen }) {
    const stored = readJsonStore(file);
    const { bounds, maximised } = stored.value;
    const valid = bounds && ['x', 'y', 'width', 'height'].every((key) => Number.isInteger(bounds[key]));
    const state = { bounds: valid ? bounds : null, maximised: maximised === true };
    let timer = null;

    function save() {
        clearTimeout(timer);
        if (!state.bounds || stored.status === 'blocked') return;
        try { writeJsonStore(file, state); } catch (error) { console.warn('[Window] Could not save the window size:', error.message); }
    }

    const fit = (size, area) => ({
        width: Math.max(MIN_SIZE.width, Math.min(size.width, area.width)),
        height: Math.max(MIN_SIZE.height, Math.min(size.height, area.height)),
    });

    return {
        /** The size, and the place when it can still be used. Without x and y Electron centres the window. */
        bounds() {
            const saved = state.bounds;
            const home = saved && screen.getAllDisplays().find(({ workArea: area }) =>
                overlap(saved.x, saved.width, area.x, area.width) >= TITLE_BAR.visibleWidth
                && overlap(saved.y, TITLE_BAR.height, area.y, area.height) >= TITLE_BAR.visibleHeight);
            if (home) return { x: saved.x, y: saved.y, ...fit(saved, home.workArea) };
            return fit(saved || DEFAULT_SIZE, screen.getPrimaryDisplay().workArea);
        },
        isMaximised: () => state.maximised,
        watch(win) {
            const remember = () => {
                if (win.isDestroyed()) return;
                state.bounds = win.getNormalBounds();
                clearTimeout(timer);
                timer = setTimeout(save, SAVE_DELAY_MS);
            };
            win.on('resize', remember);
            win.on('move', remember);
            win.on('maximize', () => { state.maximised = true; remember(); });
            win.on('unmaximize', () => { state.maximised = false; remember(); });
            win.on('close', () => { state.bounds = win.getNormalBounds(); save(); });
        },
    };
}

module.exports = { createWindowState, FILE_NAME, DEFAULT_SIZE, MIN_SIZE, SAVE_DELAY_MS };
