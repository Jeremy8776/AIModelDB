/** The MCP HTTP server and its main-process owner, run for real on loopback ports. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import http from 'http';
import crypto from 'crypto';
import { createMcpHttpServer } from '../electron/mcp/http-server.js';
import { createOAuthServer, isAllowedRedirectUri } from '../electron/mcp/oauth.js';
import { registerMcpServer } from '../electron/mcp/index.js';
import { createSecrets } from '../electron/secrets.js';

const freePort = () => new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => resolve(port));
    });
});

function post(port, pathname, body, headers = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'POST', headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
            let text = '';
            res.on('data', (c) => { text += c; });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
        });
        req.on('error', reject);
        req.end(body);
    });
}

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });

async function startServer(options) {
    const port = await freePort();
    const server = createMcpHttpServer({ port, oauth: createOAuthServer(), askConsent: async () => false, ...options });
    await server.start();
    cleanups.push(() => server.stop());
    return port;
}

describe('MCP HTTP server', () => {
    it('answers an oversize body with a 413 the client can read', async () => {
        const port = await startServer({ getToken: () => 'tok', handle: async () => ({}) });
        const res = await post(port, '/mcp', 'x'.repeat(1024 * 1024 + 10), { authorization: 'Bearer tok', 'content-type': 'application/json' });
        expect(res.status).toBe(413);
        expect(JSON.parse(res.text).error.message).toBe('Body too large');
    });

    it('answers a JSON null body on /token with 400, not 500', async () => {
        const port = await startServer({ getToken: () => 'tok', handle: async () => ({}) });
        const res = await post(port, '/token', 'null', { 'content-type': 'application/json' });
        expect(res.status).toBe(400);
        expect(JSON.parse(res.text).error).toBe('invalid_request');
    });

    it('refuses a token that stopped being valid while the body was read', async () => {
        let calls = 0;
        const handle = vi.fn(async () => ({}));
        // Valid for the first check, rotated by the second.
        const port = await startServer({ getToken: () => (calls++ === 0 ? 'tok' : 'rotated'), handle });
        const res = await post(port, '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }), { authorization: 'Bearer tok' });
        expect(res.status).toBe(401);
        expect(handle).not.toHaveBeenCalled();
    });

    it('gives each initialize a session id and passes it back with later calls', async () => {
        const handle = vi.fn(async () => ({ jsonrpc: '2.0', id: 1, result: {} }));
        const port = await startServer({ getToken: () => 'tok', handle });
        const init = await post(port, '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }), { authorization: 'Bearer tok' });
        const session = init.headers['mcp-session-id'];
        expect(session).toMatch(/^[0-9a-f-]{36}$/);
        await post(port, '/mcp', JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }), { authorization: 'Bearer tok', 'mcp-session-id': session });
        expect(handle.mock.calls.map(call => call[2])).toEqual([session, session]);
    });
});

describe('OAuth refresh and loopback rules', () => {
    it('accepts the IPv6 loopback callback: WHATWG URL keeps the brackets in hostname', () => {
        expect(new URL('http://[::1]:33418/cb').hostname).toBe('[::1]');
        expect(isAllowedRedirectUri('http://[::1]:33418/cb')).toBe(true);
    });

    it('expires refresh tokens, and lists a client until then', () => {
        let clock = 0;
        const server = createOAuthServer({ now: () => clock });
        const redirect = 'http://127.0.0.1:1/cb';
        const verifier = 'v'.repeat(64);
        const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
        const { client_id } = server.register({ redirect_uris: [redirect], client_name: 'Cursor' });
        const code = new URL(server.approve({ client_id, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256' })).searchParams.get('code');
        const tokens = server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: redirect });
        clock = 40 * 24 * 60 * 60 * 1000; // access token expired, refresh token alive
        expect(server.authorisedClients().map(c => c.clientName)).toEqual(['Cursor']);
        clock = 100 * 24 * 60 * 60 * 1000; // refresh token expired too
        expect(server.authorisedClients()).toEqual([]);
        expect(() => server.token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token })).toThrow(/expired/);
    });
});

function fakeElectron({ encrypt = true, decrypt = true, encryptThrows = false, renew = false, consent = 0, dir } = {}) {
    const handlers = new Map();
    return {
        handlers,
        deps: {
            app: { getPath: (name) => (name === 'userData' ? dir : os.tmpdir()), getVersion: () => 'test' },
            ipcMain: { handle: (name, fn) => handlers.set(name, fn), on: () => {} },
            secrets: createSecrets({
                isAsyncEncryptionAvailable: async () => encrypt,
                encryptStringAsync: async (text) => { if (encryptThrows) throw new Error('keyring locked'); return Buffer.from(`enc:${text}`); },
                decryptStringAsync: async (buffer) => { if (!decrypt) throw new Error('locked'); return { result: buffer.toString().replace(/^enc:/, ''), shouldReEncrypt: renew }; },
            }),
            dialog: { showMessageBox: vi.fn(async () => ({ response: consent })) },
            getMainWindow: () => null,
            isTrusted: () => true,
        },
    };
}

const tempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimdb-mcp-'));
    cleanups.push(async () => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
};
const readConfig = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'mcp-server.json'), 'utf8'));

describe('MCP server settings', () => {
    it('keeps an encrypted token it cannot read yet, instead of replacing it', async () => {
        const dir = tempDir();
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ tokenEncrypted: Buffer.from('enc:old').toString('hex') }));
        const { deps, handlers } = fakeElectron({ dir, decrypt: false });
        await registerMcpServer(deps).ready;
        expect(readConfig(dir).tokenEncrypted).toBe(Buffer.from('enc:old').toString('hex'));
        const status = await handlers.get('mcp-get-status')({});
        expect(status).toMatchObject({ tokenLocked: true, token: '' });
    });

    it('does not throw at startup when encryption fails, and keeps the stored token', async () => {
        const dir = tempDir();
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ token: 'plain', port: 50000 }));
        const { deps } = fakeElectron({ dir, encryptThrows: true });
        await registerMcpServer(deps).ready;
        expect(readConfig(dir)).toMatchObject({ token: 'plain', port: 50000 });
    });

    it('opens tokens of an older version, and encrypts again when the system has a newer key', async () => {
        const dir = tempDir();
        const hex = (text) => Buffer.from(text).toString('hex');
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ tokenEncrypted: hex('old'), agents: { cursor: { tokenEncrypted: hex('agent') } } }));
        const { deps, handlers } = fakeElectron({ dir, renew: true });
        registerMcpServer(deps);
        expect(await handlers.get('mcp-get-status')({})).toMatchObject({ token: 'old', tokenLocked: false, tokenEncrypted: true });
        expect(readConfig(dir)).toMatchObject({ tokenEncrypted: hex('enc:old'), agents: { cursor: { tokenEncrypted: hex('enc:agent') } } });
    });

    it('saves no new token that it could not encrypt', async () => {
        const dir = tempDir();
        await registerMcpServer(fakeElectron({ dir, encryptThrows: true }).deps).ready;
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('does not start when the app closes before the tokens are open', async () => {
        const dir = tempDir();
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ enabled: true, token: 'tok', port: await freePort() }));
        const { deps, handlers } = fakeElectron({ dir });
        const server = registerMcpServer(deps);
        await server.stop();
        await server.ready;
        expect((await handlers.get('mcp-get-status')({})).running).toBe(false);
    });

    it('keeps a damaged settings file aside instead of overwriting it', async () => {
        for (const damaged of ['{"token": "tok", "por', '', 'null', '[]']) {
            const dir = tempDir();
            fs.writeFileSync(path.join(dir, 'mcp-server.json'), damaged);
            await registerMcpServer(fakeElectron({ dir, encrypt: false }).deps).ready;
            expect(fs.readFileSync(path.join(dir, 'mcp-server.json.corrupt'), 'utf8')).toBe(damaged);
            expect(readConfig(dir).token).toBeTruthy();
        }
    });

    it('does not reset settings it could not read', async () => {
        const dir = tempDir();
        // A folder in place of the file: reading fails with something other than ENOENT.
        fs.mkdirSync(path.join(dir, 'mcp-server.json'));
        const { deps, handlers } = fakeElectron({ dir, encrypt: false });
        registerMcpServer(deps);
        const status = await handlers.get('mcp-regenerate-token')({});
        expect(status.error).toMatch(/could not be read/);
        expect(fs.readdirSync(dir)).toEqual(['mcp-server.json']);
        expect(fs.statSync(path.join(dir, 'mcp-server.json')).isDirectory()).toBe(true);
    });

    it('replaces the settings file in one step, so a failed write keeps the old one', async () => {
        const dir = tempDir();
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ token: 'tok', port: 50000 }));
        const { deps, handlers } = fakeElectron({ dir, encrypt: false });
        await registerMcpServer(deps).ready;
        fs.mkdirSync(path.join(dir, 'mcp-server.json.tmp')); // the temp file cannot be written
        await handlers.get('mcp-set-write-mode')({}, 'review');
        expect(readConfig(dir)).toMatchObject({ token: 'tok', port: 50000, writeMode: 'direct' });
    });

    it('reports when the token is stored without encryption', async () => {
        const { deps, handlers } = fakeElectron({ dir: tempDir(), encrypt: false });
        registerMcpServer(deps);
        expect((await handlers.get('mcp-get-status')({})).tokenEncrypted).toBe(false);
    });

    it('keeps serving on the old port when the new one is taken', async () => {
        const dir = tempDir();
        const oldPort = await freePort();
        fs.writeFileSync(path.join(dir, 'mcp-server.json'), JSON.stringify({ token: 'tok', port: oldPort }));
        const { deps, handlers } = fakeElectron({ dir, encrypt: false });
        const owner = registerMcpServer(deps);
        cleanups.push(() => owner.stop());
        await handlers.get('mcp-set-enabled')({}, true);
        const blocker = net.createServer();
        const takenPort = await freePort();
        await new Promise((resolve) => blocker.listen(takenPort, '127.0.0.1', resolve));
        cleanups.push(() => new Promise((resolve) => blocker.close(resolve)));
        const status = await handlers.get('mcp-set-port')({}, takenPort);
        expect(status).toMatchObject({ port: oldPort, running: true });
        expect(status.error).toMatch(/already in use/);
        expect(readConfig(dir).port).toBe(oldPort);
    });
});
