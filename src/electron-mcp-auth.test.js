import { describe, expect, it } from 'vitest';
import crypto from 'crypto';
import path from 'path';
import { createOAuthServer, isAllowedRedirectUri } from '../electron/mcp/oauth.js';
import { applyEntry, createHarnessManager, entryStatus, harnessDefinitions, parseConfig, removeEntry } from '../electron/mcp/harnesses.js';

const verifier = 'v'.repeat(64);
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
const REDIRECT = 'http://127.0.0.1:33418/callback';

function authorised(server) {
    const { client_id } = server.register({ redirect_uris: [REDIRECT], client_name: 'Claude Code' });
    const params = { client_id, redirect_uri: REDIRECT, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz' };
    const location = new URL(server.approve(params));
    return { client_id, params, code: location.searchParams.get('code'), state: location.searchParams.get('state') };
}

describe('OAuth server', () => {
    it('runs the authorization code flow with PKCE', () => {
        const server = createOAuthServer();
        const { client_id, code, state } = authorised(server);
        expect(state).toBe('xyz');
        const tokens = server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        expect(tokens.token_type).toBe('Bearer');
        expect(server.verifyAccessToken(tokens.access_token)).toBe(true);
        expect(server.authorisedClients().map(c => c.clientName)).toEqual(['Claude Code']);
    });

    it('rejects a wrong verifier and a reused code', () => {
        const server = createOAuthServer();
        const { client_id, code } = authorised(server);
        expect(() => server.token({ grant_type: 'authorization_code', code, code_verifier: 'w'.repeat(64), client_id, redirect_uri: REDIRECT })).toThrow(/PKCE/);
        expect(() => server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT })).toThrow(/invalid or expired/);
    });

    it('expires codes after five minutes', () => {
        let clock = 0;
        const server = createOAuthServer({ now: () => clock });
        const { client_id, code } = authorised(server);
        clock = 6 * 60 * 1000;
        expect(() => server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT })).toThrow(/expired/);
    });

    it('rotates refresh tokens', () => {
        const server = createOAuthServer();
        const { client_id, code } = authorised(server);
        const first = server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        const second = server.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id });
        expect(server.verifyAccessToken(first.access_token)).toBe(false);
        expect(server.verifyAccessToken(second.access_token)).toBe(true);
        expect(() => server.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })).toThrow(/invalid/);
    });

    it('refuses unregistered redirect URIs and missing PKCE', () => {
        const server = createOAuthServer();
        const { params } = authorised(server);
        expect(() => server.checkAuthorize({ ...params, redirect_uri: 'http://127.0.0.1:1/other' })).toThrow(/not registered/);
        expect(() => server.checkAuthorize({ ...params, code_challenge_method: 'plain' })).toThrow(/PKCE/);
    });

    it('only registers loopback or app-scheme callbacks', () => {
        expect(isAllowedRedirectUri('http://localhost:9999/cb')).toBe(true);
        expect(isAllowedRedirectUri('cursor://anysphere.cursor-retrieval/oauth/callback')).toBe(true);
        expect(isAllowedRedirectUri('https://evil.example/cb')).toBe(false);
        expect(isAllowedRedirectUri('http://evil.example/cb')).toBe(false);
        expect(isAllowedRedirectUri('javascript:alert(1)')).toBe(false);
        expect(() => createOAuthServer().register({ redirect_uris: ['https://evil.example/cb'] })).toThrow(/Redirect URIs/);
    });

    it('persists only token hashes and survives a restart', () => {
        let saved = null;
        const server = createOAuthServer({ onChange: (state) => { saved = state; } });
        const { client_id, code } = authorised(server);
        const tokens = server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        expect(JSON.stringify(saved)).not.toContain(tokens.access_token);
        expect(JSON.stringify(saved)).not.toContain(tokens.refresh_token);
        expect(createOAuthServer({ state: saved }).verifyAccessToken(tokens.access_token)).toBe(true);
    });

    it('lets stale clients go, so 50 old sign-ins do not block a new one', () => {
        let clock = 0;
        let saved = null;
        const server = createOAuthServer({ now: () => clock, onChange: (state) => { saved = state; } });
        for (let i = 0; i < 50; i++) {
            const { client_id, code } = authorised(server);
            server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        }
        const register = (target) => target.register({ redirect_uris: [REDIRECT], client_name: 'New' });
        expect(() => register(server)).toThrow(/Too many/); // all 50 are live
        const before = structuredClone(saved);
        clock = 91 * 24 * 60 * 60 * 1000;
        expect(register(server).client_name).toBe('New');
        expect(Object.keys(saved.grants)).toHaveLength(0);
        expect(register(createOAuthServer({ state: before, now: () => clock })).client_name).toBe('New'); // also after a restart
    });

    it('drops expired grants when it issues a new one, and keeps live ones', () => {
        let clock = 0;
        let saved = null;
        const server = createOAuthServer({ now: () => clock, onChange: (state) => { saved = state; } });
        const signIn = () => {
            const { client_id, code } = authorised(server);
            return server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        };
        signIn();
        clock = 60 * 24 * 60 * 60 * 1000;
        const live = signIn();
        clock = 91 * 24 * 60 * 60 * 1000;
        signIn();
        expect(Object.keys(saved.grants)).toHaveLength(2);
        expect(server.token({ grant_type: 'refresh_token', refresh_token: live.refresh_token }).token_type).toBe('Bearer');
    });

    it('revokeAll drops every grant', () => {
        const server = createOAuthServer();
        const { client_id, code } = authorised(server);
        const tokens = server.token({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri: REDIRECT });
        server.revokeAll();
        expect(server.verifyAccessToken(tokens.access_token)).toBe(false);
        expect(server.authorisedClients()).toEqual([]);
    });

    it('names the client behind a token, and revokes one client only', () => {
        const server = createOAuthServer();
        const first = authorised(server);
        const a = server.token({ grant_type: 'authorization_code', code: first.code, code_verifier: verifier, client_id: first.client_id, redirect_uri: REDIRECT });
        const second = authorised(server);
        const b = server.token({ grant_type: 'authorization_code', code: second.code, code_verifier: verifier, client_id: second.client_id, redirect_uri: REDIRECT });
        expect(server.clientForToken(a.access_token)).toEqual({ clientId: first.client_id, clientName: 'Claude Code' });
        expect(server.clientForToken('nope')).toBeNull();
        expect(server.revokeClient(first.client_id)).toBe(true);
        expect(server.verifyAccessToken(a.access_token)).toBe(false);
        expect(server.verifyAccessToken(b.access_token)).toBe(true);
        expect(server.revokeClient(first.client_id)).toBe(false);
    });
});

const env = { home: '/home/u', appData: '/home/u/AppData/Roaming', platform: 'win32' };
const defs = harnessDefinitions(env);
const def = (id) => defs.find(d => d.id === id);
const URL_ = 'http://127.0.0.1:47821/mcp';

describe('harness config editing', () => {
    it('adds the entry and keeps everything else', () => {
        const before = JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } });
        const after = JSON.parse(applyEntry(before, def('cursor'), URL_, 'tok'));
        expect(after.theme).toBe('dark');
        expect(after.mcpServers.other).toEqual({ command: 'x' });
        expect(after.mcpServers['ai-model-db']).toEqual({ url: URL_, headers: { Authorization: 'Bearer tok' } });
    });

    it('uses each client\'s own shape', () => {
        expect(JSON.parse(applyEntry(null, def('vscode'), URL_, 't')).servers['ai-model-db'].type).toBe('http');
        expect(JSON.parse(applyEntry(null, def('windsurf'), URL_, 't')).mcpServers['ai-model-db'].serverUrl).toBe(URL_);
        expect(JSON.parse(applyEntry(null, def('gemini-cli'), URL_, 't')).mcpServers['ai-model-db'].httpUrl).toBe(URL_);
        const desktop = JSON.parse(applyEntry(null, def('claude-desktop'), URL_, 't')).mcpServers['ai-model-db'];
        expect(desktop.args).toContain('mcp-remote');
        expect(desktop.env.AI_MODEL_DB_AUTH).toBe('Bearer t');
    });

    it('reports current, stale, none and unreadable', () => {
        const text = applyEntry('{}', def('cursor'), URL_, 'tok');
        expect(entryStatus(text, def('cursor'), URL_, 'tok')).toBe('current');
        expect(entryStatus(text, def('cursor'), URL_, 'new')).toBe('stale');
        expect(entryStatus('{}', def('cursor'), URL_, 'tok')).toBe('none');
        expect(entryStatus('{ // comment\n}', def('vscode'), URL_, 'tok')).toBe('unreadable');
    });

    it('refuses to rewrite a file that is not plain JSON', () => {
        expect(() => applyEntry('{ "servers": {}, // c\n }', def('vscode'), URL_, 't')).toThrow(/plain JSON/);
        expect(() => parseConfig('[]')).toThrow(/object/);
    });

    it('removes only its own entry', () => {
        const text = applyEntry(JSON.stringify({ mcpServers: { other: {} } }), def('cursor'), URL_, 't');
        expect(JSON.parse(removeEntry(text, def('cursor'))).mcpServers).toEqual({ other: {} });
        expect(removeEntry('{}', def('cursor'))).toBeNull();
    });
});

describe('harness manager file I/O', () => {
    function fakeFs(files) {
        return {
            existsSync: (p) => p in files || Object.keys(files).some(f => f.startsWith(p + path.sep)),
            readFileSync: (p) => { if (!(p in files)) throw Object.assign(new Error('no such file'), { code: 'ENOENT' }); return files[p]; },
            writeFileSync: (p, text) => { files[p] = text; },
            renameSync: (from, to) => { files[to] = files[from]; delete files[from]; },
            copyFileSync: (from, to) => { files[to] = files[from]; },
            mkdirSync: () => {},
        };
    }

    it('writes through a symlinked config, keeping the link', () => {
        const link = def('cursor').configPath;
        const real = path.join(path.sep, 'dotfiles', 'cursor-mcp.json');
        const files = { [real]: '{"mcpServers":{}}' };
        const fs = { ...fakeFs(files), existsSync: (p) => p === link || p in files, realpathSync: (p) => (p === link ? real : p),
            readFileSync: (p) => files[p === link ? real : p] };
        createHarnessManager({ fs, env }).connect('cursor', URL_, 't');
        expect(JSON.parse(files[real]).mcpServers['ai-model-db']).toBeTruthy();
        expect(files[link]).toBeUndefined();
        expect(files[`${real}.aimodeldb-backup`]).toBe('{"mcpServers":{}}');
    });

    it('never writes a config it could not read', () => {
        const file = def('cursor').configPath;
        const original = '{"mcpServers":{"other":{}},"theme":"dark"}';
        for (const code of ['EBUSY', 'EPERM', 'EACCES', undefined]) {
            const files = { [file]: original };
            const fs = { ...fakeFs(files), readFileSync: () => { throw Object.assign(new Error('locked'), { code }); } };
            const manager = createHarnessManager({ fs, env });
            expect(() => manager.connect('cursor', URL_, 't')).toThrow(/nothing was changed/);
            expect(() => manager.disconnect('cursor')).toThrow(/nothing was changed/);
            expect(files).toEqual({ [file]: original });
            expect(manager.list(URL_, 't').find(a => a.id === 'cursor').status).toBe('unreadable');
        }
    });

    it('creates the config when there is none', () => {
        const files = {};
        createHarnessManager({ fs: fakeFs(files), env }).connect('cursor', URL_, 't');
        expect(JSON.parse(files[def('cursor').configPath]).mcpServers['ai-model-db']).toBeTruthy();
    });

    it('detects installed agents, backs up once, and writes atomically', () => {
        const cursorConfig = def('cursor').configPath;
        const files = { [cursorConfig]: '{"mcpServers":{}}' };
        const manager = createHarnessManager({ fs: fakeFs(files), env });
        const cursor = manager.list(URL_, 't').find(a => a.id === 'cursor');
        expect(cursor).toMatchObject({ installed: true, status: 'none' });
        expect(manager.list(URL_, 't').find(a => a.id === 'windsurf').installed).toBe(false);

        manager.connect('cursor', URL_, 't');
        expect(files[`${cursorConfig}.aimodeldb-backup`]).toBe('{"mcpServers":{}}');
        expect(files[`${cursorConfig}.aimodeldb-tmp`]).toBeUndefined();
        expect(manager.list(URL_, 't').find(a => a.id === 'cursor').status).toBe('current');

        manager.connect('cursor', URL_, 't2');
        expect(files[`${cursorConfig}.aimodeldb-backup`]).toBe('{"mcpServers":{}}'); // first backup kept

        manager.disconnect('cursor');
        expect(manager.list(URL_, 't2').find(a => a.id === 'cursor').status).toBe('none');
    });
});
