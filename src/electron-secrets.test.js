/** API keys encrypted for the renderer, with the async safeStorage calls. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSecrets, registerSecretHandlers } from '../electron/secrets.js';

function setup({ available = true, fail = false, trusted = true } = {}) {
    const handlers = new Map();
    const safeStorage = {
        isAsyncEncryptionAvailable: async () => available,
        encryptStringAsync: async (text) => { if (fail) throw new Error('locked'); return Buffer.from(text).reverse(); },
        decryptStringAsync: async (buffer) => { if (fail) throw new Error('locked'); return { result: Buffer.from(buffer).reverse().toString(), shouldReEncrypt: false }; },
    };
    registerSecretHandlers({ ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, isTrusted: () => trusted, secrets: createSecrets(safeStorage) });
    return { encrypt: (text) => handlers.get('encrypt-string')({}, text), decrypt: (hex) => handlers.get('decrypt-string')({}, hex) };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('saved API keys', () => {
    it('come back as they were, also from before keys had a prefix', async () => {
        const { encrypt, decrypt } = setup();
        expect(await decrypt(await encrypt('sk-123'))).toBe('sk-123');
        expect(await decrypt(Buffer.from('sk-old').reverse().toString('hex'))).toBe('sk-old');
    });

    it('are refused to another page, and reported as unavailable or unreadable', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const options of [{ trusted: false }, { available: false }]) {
            const { encrypt, decrypt } = setup(options);
            expect(await encrypt('sk-123')).toBeNull();
            expect(await decrypt('00')).toBeNull();
        }
        const { encrypt, decrypt } = setup({ fail: true });
        await expect(encrypt('sk-123')).rejects.toThrow('locked');
        expect(await decrypt('00')).toBeNull();
    });
});
