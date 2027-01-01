/**
 * Bearer tokens in the Agent Access settings file: the shared one, and one for each agent that
 * was set up with Connect.
 *
 * An entry is { token, lockedToken }. `token` is null while the system keychain cannot read the
 * stored copy. That copy is then in `lockedToken`, and is written back as it was.
 */
const crypto = require('crypto');

const newToken = () => crypto.randomBytes(32).toString('base64url');

function createTokenStore(safeStorage) {
    const canEncrypt = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };

    return {
        canEncrypt,
        /** Reads { tokenEncrypted } or { token } from the file. */
        open(raw) {
            if (raw && typeof raw.tokenEncrypted === 'string') {
                let token = null;
                if (canEncrypt()) {
                    try { token = safeStorage.decryptString(Buffer.from(raw.tokenEncrypted, 'hex')); } catch { token = null; }
                }
                return { token: token || null, lockedToken: token ? null : raw.tokenEncrypted };
            }
            return { token: raw && typeof raw.token === 'string' && raw.token ? raw.token : null, lockedToken: null };
        },
        /** The form to save. Throws when encryption is available but fails. */
        seal({ token, lockedToken }) {
            if (!token) return { tokenEncrypted: lockedToken }; // keep what we cannot read
            if (canEncrypt()) return { tokenEncrypted: safeStorage.encryptString(token).toString('hex') };
            // shortcut: plain file when the OS keychain is unavailable (some Linux
            // desktops); the panel warns. Upgrade: re-encrypt once a keychain appears.
            return { token };
        },
    };
}

module.exports = { createTokenStore, newToken };
