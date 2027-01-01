/**
 * Bearer tokens in the Agent Access settings file: the shared one, and one for each agent that
 * was set up with Connect.
 *
 * An entry is { token, sealed }. `sealed` is the form for the file: { tokenEncrypted }, or
 * { token } on a system without encryption. It is made once, with the token, so saving the
 * settings never has to wait for the system keychain.
 *
 * - `token` is null while the keychain cannot read the stored copy. That copy stays in `sealed`,
 *   and is written back as it was.
 * - `sealed` is null when encryption is available but failed. Such an entry must not be saved.
 */
const crypto = require('crypto');

const newToken = () => crypto.randomBytes(32).toString('base64url');

/** No token at all. */
const NO_TOKEN = Object.freeze({ token: null, sealed: null });

function createTokenStore(secrets) {
    async function seal(token) {
        // shortcut: plain file when the OS keychain is unavailable (some Linux
        // desktops); the panel warns. Upgrade: re-encrypt once a keychain appears.
        if (!(await secrets.available())) return { token };
        try {
            return { tokenEncrypted: await secrets.encrypt(token) };
        } catch (error) {
            console.error('[MCP] Could not encrypt a token:', error);
            return null;
        }
    }

    return {
        canEncrypt: () => secrets.available(),
        async create() {
            const token = newToken();
            return { token, sealed: await seal(token) };
        },
        /** Reads { tokenEncrypted } or { token } from the file. */
        async open(raw) {
            if (raw && typeof raw.tokenEncrypted === 'string') {
                const sealed = { tokenEncrypted: raw.tokenEncrypted };
                if (!(await secrets.available())) return { token: null, sealed };
                try {
                    const { text, renew } = await secrets.decrypt(raw.tokenEncrypted);
                    return { token: text || null, sealed: (renew && text && await seal(text)) || sealed };
                } catch {
                    return { token: null, sealed };
                }
            }
            if (!raw || typeof raw.token !== 'string' || !raw.token) return NO_TOKEN;
            // Plain in the file already, so keeping it plain is no worse when encryption fails.
            return { token: raw.token, sealed: await seal(raw.token) || { token: raw.token } };
        },
    };
}

module.exports = { createTokenStore, NO_TOKEN };
