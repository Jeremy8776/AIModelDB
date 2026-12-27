/**
 * Browser permission policy: everything is refused (camera, microphone, location,
 * notifications, clipboard read...) except writing to the clipboard, which the Copy buttons
 * need, and only from the main window's own page.
 *
 * Chromium asks through two hooks: `request` for a prompt and `check` for a silent look
 * (navigator.permissions.query, and some APIs before they run). Both use the same rule, so
 * they cannot disagree.
 */
const { isTrustedSenderUrl } = require('./security');

const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);

function createPermissionRule({ getMainWindow, isDev }) {
    return (webContents, permission, details = {}) => {
        if (!ALLOWED_PERMISSIONS.has(permission)) return false;
        const win = getMainWindow();
        if (!webContents || !win || win.isDestroyed() || webContents !== win.webContents) return false;
        if (details.isMainFrame === false) return false;
        // The page in the window, and the frame that asks when Electron names it.
        return isTrustedSenderUrl(webContents.getURL(), { isDev })
            && (!details.requestingUrl || isTrustedSenderUrl(details.requestingUrl, { isDev }));
    };
}

function installPermissionHandlers(session, options) {
    const allowed = createPermissionRule(options);
    session.setPermissionRequestHandler((webContents, permission, callback, details) => {
        callback(allowed(webContents, permission, details));
    });
    session.setPermissionCheckHandler((webContents, permission, _origin, details) => allowed(webContents, permission, details));
}

module.exports = { installPermissionHandlers };
