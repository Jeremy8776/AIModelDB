/**
 * Small JSON settings files owned by the main process (userData/*.json).
 *
 * Invariants:
 *  - A write goes to a temp file, is flushed, then renamed over the target, so a crash
 *    mid-write never leaves half a file.
 *  - Only "file missing" means first run. A file that exists but cannot be read (locked,
 *    no permission) is reported as `blocked`, and the caller must not save over it.
 *  - A file that is not a JSON object is moved to `<file>.corrupt` before anything else is
 *    written, so what the user had is still on disk.
 */
const nodeFs = require('fs');

/**
 * @returns {{ status: 'ok' | 'missing' | 'corrupt' | 'blocked', value: object, error?: Error }}
 *   `value` is {} unless status is 'ok'.
 */
function readJsonStore(file, { fs = nodeFs } = {}) {
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (error) {
        return error && error.code === 'ENOENT'
            ? { status: 'missing', value: {} }
            : { status: 'blocked', value: {}, error };
    }
    let value = null;
    try { value = JSON.parse(text); } catch { /* handled below */ }
    if (value && typeof value === 'object' && !Array.isArray(value)) return { status: 'ok', value };
    try {
        fs.renameSync(file, `${file}.corrupt`);
    } catch (error) {
        return { status: 'blocked', value: {}, error };
    }
    return { status: 'corrupt', value: {} };
}

/** Atomic replace. Throws when the file could not be written; the old file is then intact. */
function writeJsonStore(file, value, { fs = nodeFs } = {}) {
    const temp = `${file}.tmp`;
    try {
        fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600, flush: true });
        fs.renameSync(temp, file);
    } catch (error) {
        try { fs.rmSync(temp, { force: true }); } catch { /* nothing more to clean */ }
        throw error;
    }
}

module.exports = { readJsonStore, writeJsonStore };
