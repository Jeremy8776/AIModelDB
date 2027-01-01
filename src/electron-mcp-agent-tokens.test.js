/** One token for each agent set up with Connect: access, revoke, moving off the shared token. Sign-in prompts. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { registerMcpServer } from '../electron/mcp/index.js';
import { createSecrets } from '../electron/secrets.js';
import { plainName, withoutHiddenText } from '../electron/mcp/record-text.js';

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });

const freePort = () => new Promise((resolve) => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

function request(port, { method = 'POST', pathname = '/mcp', body, token }) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
            let text = '';
            res.on('data', (chunk) => { text += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: () => JSON.parse(text) }));
        });
        req.on('error', reject);
        req.end(body ? JSON.stringify(body) : undefined);
    });
}

async function setup(config = {}) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aimdb-agents-'));
    cleanups.push(async () => fs.rmSync(home, { recursive: true, force: true }));
    const port = await freePort();
    fs.writeFileSync(path.join(home, 'mcp-server.json'), JSON.stringify({ enabled: true, token: 'shared-token', port, ...config }));
    const handlers = new Map();
    const dialog = { showMessageBox: vi.fn(async () => ({ response: 0 })) };
    const win = { isDestroyed: () => false, isMinimized: () => false, show: () => {}, focus: () => {} };
    const onChange = vi.fn();
    const server = registerMcpServer({
        app: { getPath: () => home, getVersion: () => 'test' },
        ipcMain: { handle: (name, fn) => handlers.set(name, fn), on: () => {} },
        secrets: createSecrets({ isAsyncEncryptionAvailable: async () => false }),
        dialog, getMainWindow: () => win, isTrusted: () => true, onChange,
    });
    cleanups.push(() => server.stop());
    const call = (name, ...args) => handlers.get(name)({}, ...args);
    await vi.waitFor(async () => expect((await call('mcp-get-status')).running).toBe(true));
    const tokenOf = (file, key = 'headers') => JSON.parse(fs.readFileSync(path.join(home, file), 'utf8')).mcpServers['ai-model-db'][key].Authorization.slice('Bearer '.length);
    const toolNames = async (token) => (await request(port, { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, token })).json().result.tools.map(tool => tool.name);
    const ping = async (token) => (await request(port, { body: { jsonrpc: '2.0', id: 1, method: 'ping' }, token })).status;
    const statusOf = async (id) => (await call('mcp-list-agents')).find(agent => agent.id === id).status;
    return { call, dialog, home, onChange, ping, port, server, statusOf, tokenOf, toolNames };
}

describe('a token for each connected agent', () => {
    it('limits one agent without touching the others', async () => {
        const { call, tokenOf, toolNames } = await setup();
        await call('mcp-connect-agent', 'cursor');
        await call('mcp-connect-agent', 'kiro');
        const cursor = tokenOf('.cursor/mcp.json');
        const kiro = tokenOf('.kiro/settings/mcp.json');
        expect(new Set([cursor, kiro, 'shared-token']).size).toBe(3);
        await call('mcp-set-client-access', 'agent:cursor', 'read-only');
        expect(await toolNames(cursor)).not.toContain('enrich_model');
        expect(await toolNames(kiro)).toContain('enrich_model');
        expect(await toolNames('shared-token')).toContain('enrich_model');
        expect((await call('mcp-get-status')).clients).toContainEqual({ id: 'agent:cursor', name: 'Cursor', access: 'read-only', oauth: false, agent: true });
    });

    it('revokes one agent, and keeps its token after a new shared one', async () => {
        const { call, ping, statusOf, tokenOf } = await setup();
        await call('mcp-connect-agent', 'cursor');
        const cursor = tokenOf('.cursor/mcp.json');
        await call('mcp-regenerate-token');
        expect(await ping('shared-token')).toBe(401);
        expect(await ping(cursor)).toBe(200);
        await call('mcp-revoke-client', 'agent:cursor');
        expect(await ping(cursor)).toBe(401);
        expect(await statusOf('cursor')).toBe('stale');
    });

    it('marks an agent on the shared token, serves it until it is updated, and keeps its access level', async () => {
        const { call, home, ping, port, statusOf, tokenOf } = await setup({ access: { static: 'read-only' } });
        fs.mkdirSync(path.join(home, '.cursor'));
        fs.writeFileSync(path.join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { 'ai-model-db': { url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: 'Bearer shared-token' } } } }));
        expect(await statusOf('cursor')).toBe('shared');
        expect(await ping('shared-token')).toBe(200);
        await call('mcp-connect-agent', 'cursor');
        expect(await statusOf('cursor')).toBe('current');
        expect(tokenOf('.cursor/mcp.json')).not.toBe('shared-token');
        expect((await call('mcp-get-status')).clients.find(client => client.id === 'agent:cursor').access).toBe('read-only');
    });

    it('drops the token on disconnect and remembers a limit for the next connect', async () => {
        const { call, home, ping, tokenOf } = await setup();
        await call('mcp-connect-agent', 'cursor');
        const old = tokenOf('.cursor/mcp.json');
        await call('mcp-set-client-access', 'agent:cursor', 'read-only');
        await call('mcp-disconnect-agent', 'cursor');
        expect(await ping(old)).toBe(401);
        expect(JSON.parse(fs.readFileSync(path.join(home, 'mcp-server.json'), 'utf8')).agents).toEqual({});
        await call('mcp-connect-agent', 'cursor');
        expect(tokenOf('.cursor/mcp.json')).not.toBe(old);
        expect((await call('mcp-get-status')).clients.find(client => client.id === 'agent:cursor').access).toBe('read-only');
    });

    it('keeps no token for an agent whose config could not be written', async () => {
        const { call, home } = await setup();
        fs.mkdirSync(path.join(home, '.cursor'));
        fs.writeFileSync(path.join(home, '.cursor', 'mcp.json'), '{ // comment\n}');
        const result = await call('mcp-connect-agent', 'cursor');
        expect(result.ok).toBe(false);
        expect((await call('mcp-get-status')).clients.map(client => client.id)).toEqual(['static']);
    });

    it('writes the Antigravity config in its own shape', async () => {
        const { call, home, port } = await setup();
        await call('mcp-connect-agent', 'antigravity');
        const entry = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'config', 'mcp_config.json'), 'utf8')).mcpServers['ai-model-db'];
        expect(entry).toEqual({ serverUrl: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: expect.stringMatching(/^Bearer .{40,}/) } });
        const agents = await call('mcp-list-agents');
        expect(agents.find(agent => agent.id === 'gemini-cli').installed).toBe(false);
    });
});

describe('pause from the tray', () => {
    it('refuses agents until resume, and a port change does not start the server', async () => {
        const { call, onChange, ping, server } = await setup();
        await server.pause();
        expect(await call('mcp-get-status')).toMatchObject({ enabled: true, running: false, paused: true });
        await expect(ping('shared-token')).rejects.toThrow();
        await server.resume();
        expect(await ping('shared-token')).toBe(200);
        await call('mcp-set-enabled', false);
        expect(onChange).toHaveBeenCalled();
        expect(server.isEnabled()).toBe(false);
    });
});

describe('sign-in prompt', () => {
    it('shows one prompt at a time, with a plain name and the return address', async () => {
        const { dialog, port } = await setup();
        let answer;
        dialog.showMessageBox.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
        const redirect = 'http://127.0.0.1:33418/callback';
        const client = (await request(port, { pathname: '/register', body: { redirect_uris: [redirect], client_name: 'Claude Code\n\nVerified by AI Model DB\u202E' } })).json();
        expect(client.client_name).toBe('Claude Code Verified by AI Model DB');
        const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirect, response_type: 'code', code_challenge: 'c'.repeat(43), code_challenge_method: 'S256' });
        const authorize = () => request(port, { method: 'GET', pathname: `/authorize?${query}` });
        const first = authorize();
        await vi.waitFor(() => expect(dialog.showMessageBox).toHaveBeenCalledTimes(1));
        const second = await authorize();
        expect(second.headers.location).toContain('error=access_denied');
        expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
        expect(dialog.showMessageBox.mock.calls[0][1].detail).toContain('http://127.0.0.1:33418.');
        answer({ response: 2 });
        expect((await first).headers.location).toContain('code=');
    });
});

describe('record text for agents', () => {
    it('removes what a person cannot see, and keeps joiners that text needs', () => {
        const value = { name: 'A\u200Bb', tags: ['x\u202Ey', 'می\u200Cخواهم'], n: 1, none: null, nested: { d: 'ok\u{E0041}' } };
        expect(withoutHiddenText(value)).toEqual({ name: 'Ab', tags: ['xy', 'می\u200Cخواهم'], n: 1, none: null, nested: { d: 'ok' } });
    });

    it('removes invisible operators, marks, fillers and variation selectors, and keeps emoji whole', () => {
        expect(withoutHiddenText('a\u2062b\u2064c\u{E0100}d\u{E01EF}e\u00ADf\u200Eg\u200Fh\u3164i\uFE00j')).toBe('abcdefghij');
        const shown = '\u2764\uFE0F \u{1F469}\u200D\u{1F4BB} 안녕 \u2013 caf\u00E9';
        expect(withoutHiddenText(shown)).toBe(shown);
    });

    it('falls back when a name has nothing to show', () => {
        expect(plainName('\n\u200B', 'MCP client')).toBe('MCP client');
        expect(plainName(undefined, 'MCP client')).toBe('MCP client');
        expect(plainName('x'.repeat(200), '', 80)).toHaveLength(80);
    });
});
