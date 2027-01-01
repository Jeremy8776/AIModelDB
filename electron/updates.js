/**
 * App updates: when to check, what to tell the renderer, and when an install may run.
 *
 * Invariants:
 *  - Background checks start from here: one after launch, then one a day while the app stays
 *    open. None runs while a verified update waits for its install. The renderer only asks for
 *    a check when the user clicks.
 *  - Every 'update-error' carries a `reason` code and `background`. `background: true` means
 *    the user did not ask and nothing is wrong with a file, so the renderer stays quiet
 *    (offline at start). A failed signature check is never background.
 *  - Nothing installs, by button or on quit, unless checkDownloadedUpdate accepted that file.
 *  - The renderer can miss an event (still loading, or the page was reloaded), so the last
 *    one that matters is kept and sent again by replay().
 *  - macOS cannot update itself: releases hold a .dmg only and the updater needs a .zip. There
 *    we only announce the new version (`manualDownload: true`) and the UI links to it.
 *
 * Reasons: those of update-verify.js, plus 'not-verified' (install asked for with no accepted
 * file), 'dev-build', and 'update-failed' for errors from electron-updater itself.
 */
const fs = require('fs');
const { checkDownloadedUpdate } = require('./update-verify');

const BACKGROUND_CHECK_DELAY_MS = 3000;
const BACKGROUND_CHECK_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {{ autoUpdater: object, isDev: boolean, platform: string,
 *   send: (status: string, data: object) => void, beforeInstall?: () => void,
 *   installFailed?: () => void, verify?: Function, removeFile?: Function }} deps
 *   beforeInstall / installFailed let the owner give up and retake the single-instance lock.
 */
function createUpdateController({
    autoUpdater, isDev, platform, send,
    beforeInstall = () => {}, installFailed = () => {},
    verify = checkDownloadedUpdate,
    removeFile = (file) => fs.promises.rm(file, { force: true }),
}) {
    const manualDownload = platform === 'darwin';
    // Path of the downloaded update that passed verification, or null. install() needs it.
    let verifiedFile = null;
    // True from a click until the work it started ends, so its failure is shown.
    let userAsked = false;
    let installing = false;
    let scheduled = false;
    let lastEvent = null;

    autoUpdater.autoDownload = !manualDownload;
    // Off until a downloaded update passes the signature check. If this started as true,
    // quitting the app would install an update nobody has verified.
    autoUpdater.autoInstallOnAppQuit = false;

    /** `keep`: send again after a page reload. An error or a new check clears what was kept. */
    function emit(status, data = {}, { keep = false } = {}) {
        lastEvent = keep ? { status, data } : null;
        send(status, data);
    }

    function fail(reason, message, { background = false } = {}) {
        emit('update-error', { reason, message, background });
    }

    autoUpdater.on('checking-for-update', () => emit('checking-for-update'));
    autoUpdater.on('update-available', (info) => {
        if (manualDownload) userAsked = false; // nothing follows
        emit('update-available', { ...info, manualDownload }, { keep: true });
    });
    autoUpdater.on('update-not-available', (info) => {
        userAsked = false;
        emit('update-not-available', info);
    });
    // Not through emit: progress must not clear the kept 'update-available'.
    autoUpdater.on('download-progress', (progress) => send('download-progress', progress));

    // electron-updater has only checked the file against latest.yml, which sits on the same
    // release. Verify our own signature before the renderer is told an update is ready.
    autoUpdater.on('update-downloaded', async (info) => {
        verifiedFile = null;
        autoUpdater.autoInstallOnAppQuit = false;
        userAsked = false;

        const result = await verify({ filePath: info.downloadedFile, version: info.version });
        if (!result.ok) {
            console.error('[AutoUpdater] Update rejected:', result.reason);
            if (result.discard && info.downloadedFile) await removeFile(info.downloadedFile).catch(() => {});
            fail(result.reason, result.message);
            return;
        }

        verifiedFile = info.downloadedFile;
        // Install on quit is allowed again, for this verified file only. electron-updater adds
        // its quit handler when the download ends and only if the flag was already true, so
        // add it now. (macOS has no such handler.)
        autoUpdater.autoInstallOnAppQuit = true;
        if (typeof autoUpdater.addQuitHandler === 'function') autoUpdater.addQuitHandler();
        emit('update-downloaded', info, { keep: true });
    });

    autoUpdater.on('error', (error) => {
        console.error('[AutoUpdater] Error:', error);
        const background = !userAsked;
        userAsked = false;
        if (installing) {
            installing = false;
            installFailed();
        }
        fail('update-failed', (error && error.message) || 'Update failed', { background });
    });

    // These promises reject after the 'error' event above has already reported the failure.
    const ignoreReported = () => {};
    const runCheck = () => autoUpdater.checkForUpdates()
        .then((result) => result && result.downloadPromise && result.downloadPromise.catch(ignoreReported))
        .catch(ignoreReported);

    function check() {
        userAsked = true;
        if (isDev) {
            userAsked = false;
            fail('dev-build', 'Updates are only checked in the installed app.');
            return;
        }
        runCheck();
    }

    function scheduleBackgroundCheck() {
        if (isDev || scheduled) return;
        scheduled = true;
        setTimeout(runCheck, BACKGROUND_CHECK_DELAY_MS);
        setInterval(() => { if (!verifiedFile && !userAsked) runCheck(); }, BACKGROUND_CHECK_EVERY_MS);
    }

    function download() {
        if (isDev || manualDownload) return;
        userAsked = true;
        autoUpdater.downloadUpdate().catch(ignoreReported);
    }

    function install() {
        if (!verifiedFile) {
            fail('not-verified', 'Update not installed. It has not passed verification.');
            return;
        }
        userAsked = true;
        installing = true;
        beforeInstall();
        autoUpdater.quitAndInstall();
    }

    return {
        check,
        scheduleBackgroundCheck,
        download,
        install,
        /** Call when a page has loaded and is listening. */
        replay: () => { if (lastEvent) send(lastEvent.status, lastEvent.data); },
    };
}

module.exports = { createUpdateController, BACKGROUND_CHECK_DELAY_MS, BACKGROUND_CHECK_EVERY_MS };
