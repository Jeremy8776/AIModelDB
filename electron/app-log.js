/**
 * A small log file on this computer, so a crash or a failed sync leaves a trace.
 *
 * Invariants:
 *  - Nothing here is ever sent. The user opens the folder and decides what to share.
 *  - Keys and tokens are removed before a line is written, and the home folder becomes "~",
 *    so the user's name on this computer does not end up in a shared file.
 *  - It never throws and never logs through `console` (that would loop). If the disk refuses
 *    a line, the line is lost.
 *  - Two files at most: app.log and app.old.log, about 1 MB each. A flood is cut per minute.
 */
const nodeFs = require('fs');
const path = require('path');
const util = require('util');
const { redactSecrets } = require('./proxy-response');

const LOG_FILE = 'app.log';
const OLD_LOG_FILE = 'app.old.log';
const MAX_BYTES = 1024 * 1024;
const MAX_ENTRY_CHARS = 4000;
const MAX_ENTRIES_PER_MINUTE = 200;

/**
 * Finds the home folder in every way a line can hold it: with single or doubled backslashes (Node
 * prints the path of a file error escaped), with forward slashes, and with %20 in a file address.
 * Null when there is no home folder, or when it is the root of the disk.
 */
function homePattern(home) {
    const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const folders = home.split(/[\\/]+/).filter(Boolean);
    if (folders.length === 0) return null;
    const names = folders.map((name) => `(?:${literal(name)}|${literal(encodeURI(name))})`);
    const separator = '(?:\\\\+|/+)';
    return new RegExp((/^[\\/]/.test(home) ? separator : '') + names.join(separator), 'gi');
}

function createAppLog({ dir, home = '', fs = nodeFs, now = Date.now, maxBytes = MAX_BYTES }) {
    const file = path.join(dir, LOG_FILE);
    const homeFolder = homePattern(home);
    let size = null; // read from the disk at the first write
    let minute = 0;
    let written = 0;
    let dropped = 0;

    function append(line) {
        try {
            if (size === null) {
                fs.mkdirSync(dir, { recursive: true });
                size = fs.existsSync(file) ? fs.statSync(file).size : 0;
            }
            if (size > 0 && size + Buffer.byteLength(line) > maxBytes) {
                fs.renameSync(file, path.join(dir, OLD_LOG_FILE));
                size = 0;
            }
            fs.appendFileSync(file, line, { mode: 0o600 });
            size += Buffer.byteLength(line);
        } catch { /* a log must never break the app */ }
    }

    function clean(parts) {
        // Redact first and shorten second, so a cut cannot leave half a key that looks harmless.
        let text = redactSecrets(util.format(...parts));
        if (homeFolder) text = text.replace(homeFolder, '~');
        return text.slice(0, MAX_ENTRY_CHARS).replace(/\r?\n/g, '\n    ');
    }

    function write(level, ...parts) {
        try {
            const time = now();
            const stamp = new Date(time).toISOString();
            if (Math.floor(time / 60_000) !== minute) {
                minute = Math.floor(time / 60_000);
                written = 0;
                if (dropped > 0) append(`${stamp} warn  ${dropped} more lines were left out\n`);
                dropped = 0;
            }
            if (written >= MAX_ENTRIES_PER_MINUTE) { dropped++; return; }
            written++;
            append(`${stamp} ${level.padEnd(5)} ${clean(parts)}\n`);
        } catch { /* as above */ }
    }

    return {
        dir,
        write,
        /** Also writes the warnings and errors of the main process. They still go to the console. */
        captureConsole(target) {
            for (const level of ['warn', 'error']) {
                const original = target[level].bind(target);
                target[level] = (...parts) => { original(...parts); write(level, ...parts); };
            }
        },
        /** Warnings and errors of the page, which include uncaught errors and failed sources of a sync. */
        watchPage(webContents) {
            webContents.on('console-message', (details) => {
                if (details.level !== 'warning' && details.level !== 'error') return;
                write(details.level === 'error' ? 'error' : 'warn', '[Page]', details.message);
            });
        },
        /** For electron-updater, which wants an object with these methods. */
        logger: {
            info: (...parts) => write('info', '[Updater]', ...parts),
            warn: (...parts) => write('warn', '[Updater]', ...parts),
            error: (...parts) => write('error', '[Updater]', ...parts),
            debug: () => {},
        },
    };
}

module.exports = { createAppLog, LOG_FILE, OLD_LOG_FILE, MAX_ENTRIES_PER_MINUTE };
