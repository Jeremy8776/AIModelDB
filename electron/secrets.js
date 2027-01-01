/**
 * Encryption with the key store of the operating system (Electron safeStorage).
 *
 * Invariants:
 *  - Only the async calls are used. Electron 46 removes the old ones. Text that an older
 *    version of the app encrypted with them opens here too: the key is the same.
 *  - The async calls work only after the app is ready.
 */
const SECRET_PREFIX = 'ai-model-db-secret:';

function createSecrets(safeStorage) {
    return {
        async available() {
            try { return await safeStorage.isAsyncEncryptionAvailable() === true; } catch { return false; }
        },
        /** @returns {Promise<string>} hex. Rejects when encryption fails. */
        async encrypt(text) {
            return (await safeStorage.encryptStringAsync(text)).toString('hex');
        },
        /** @returns {Promise<{ text: string, renew: boolean }>} `renew`: the system has a newer key, so encrypt it again. */
        async decrypt(hex) {
            const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(hex, 'hex'));
            return { text: result, renew: shouldReEncrypt === true };
        },
    };
}

/** The renderer keeps its API keys in localStorage, encrypted through these two calls. */
function registerSecretHandlers({ ipcMain, isTrusted, secrets }) {
    ipcMain.handle('encrypt-string', async (event, plainText) => {
        if (!isTrusted(event)) return null;
        if (!(await secrets.available())) {
            console.warn('[SafeStorage] Encryption is not available');
            return null;
        }
        try {
            return await secrets.encrypt(`${SECRET_PREFIX}${plainText}`);
        } catch (error) {
            console.error('[SafeStorage] Encryption failed:', error);
            throw error;
        }
    });

    ipcMain.handle('decrypt-string', async (event, encryptedHex) => {
        if (!isTrusted(event)) return null;
        if (!(await secrets.available())) {
            console.warn('[SafeStorage] Encryption is not available');
            return null;
        }
        try {
            const { text } = await secrets.decrypt(encryptedHex);
            // Text without the prefix comes from an old version. It is still the key.
            return text.startsWith(SECRET_PREFIX) ? text.slice(SECRET_PREFIX.length) : text;
        } catch (error) {
            console.error('[SafeStorage] Decryption failed:', error);
            return null; // wrong key or damaged text; the renderer keeps the stored copy
        }
    });
}

module.exports = { createSecrets, registerSecretHandlers };
