/** The stdio bridge of mcp-bridge/, against the real HTTP server of the app. */
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import net from 'net';
import { spawn } from 'child_process';
import { createMcpHttpServer } from '../electron/mcp/http-server.js';
import { createOAuthServer } from '../electron/mcp/oauth.js';
import { handleMessage } from '../electron/mcp/protocol.js';
import { createBridge, readSettings, CLOSED, REFUSED, STATUS_TOOL, VERSION } from '../mcp-bridge/server/index.js';

const INITIALIZE = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } };
const LIST = { jsonrpc: '2.0', id: 2, method: 'tools/list' };
const call = (name) => ({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: {} } });

const cleanups = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()(); });

const freePort = () => new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => resolve(port));
    });
});

async function startApp(port, sessions = []) {
    const context = {
        serverInfo: { name: 'ai-model-db', version: 'app' },
        tools: [{ name: 'db_stats', description: 'Counts', inputSchema: { type: 'object', properties: {} } }],
        callTool: async () => ({ models: 3 }),
    };
    const server = createMcpHttpServer({
        port, oauth: createOAuthServer(), askConsent: async () => false, getToken: () => 'tok',
        handle: (message, _caller, session) => { sessions.push([message.method, session]); return handleMessage(message, context); },
    });
    await server.start();
    cleanups.push(() => server.stop());
    return server;
}

function bridgeTo(port, token = 'tok') {
    const sent = [];
    const bridge = createBridge({ port, token, send: (message) => sent.push(message) });
    return { sent, ask: async (message) => { const from = sent.length; await bridge.handle(message); return sent.slice(from); } };
}

const toolNames = (message) => message.result.tools.map((tool) => tool.name);

describe('with the app open', () => {
    it('passes messages on, in the session the app gave', async () => {
        const port = await freePort();
        const sessions = [];
        await startApp(port, sessions);
        const { ask } = bridgeTo(port);
        const [hello] = await ask(INITIALIZE);
        expect(hello.result.serverInfo.version).toBe('app');
        expect(hello.result.capabilities.tools.listChanged).toBe(true);
        expect(await ask({ jsonrpc: '2.0', method: 'notifications/initialized' })).toEqual([]);
        expect(toolNames((await ask(LIST))[0])).toEqual(['db_stats']);
        expect((await ask(call('db_stats')))[0].result.isError).toBeFalsy();
        expect(new Set(sessions.slice(1).map(([, session]) => session)).size).toBe(1);
        expect(sessions[0][1]).toBe(sessions[1][1]);
    });

    it('says so when the token is wrong', async () => {
        const port = await freePort();
        await startApp(port);
        const { ask } = bridgeTo(port, 'old');
        expect((await ask(INITIALIZE))[0].result.instructions).toBe(REFUSED);
        const [answer] = await ask(call('app_status'));
        expect(answer.result).toEqual({ content: [{ type: 'text', text: REFUSED }], isError: false });
    });
});

describe('with the app closed', () => {
    it('still starts, and offers one tool that says what to do', async () => {
        const { ask } = bridgeTo(await freePort());
        const [hello] = await ask(INITIALIZE);
        expect(hello.result.protocolVersion).toBe('2025-06-18');
        expect((await ask(LIST))[0].result.tools).toEqual([STATUS_TOOL]);
        expect((await ask(call('app_status')))[0].result.content[0].text).toBe(CLOSED);
        expect((await ask(call('search_models')))[0].result.isError).toBe(true);
        expect((await ask({ jsonrpc: '2.0', id: 9, method: 'resources/read', params: {} }))[0].error.message).toBe(CLOSED);
    });

    it('connects when the app opens later, and tells the client to read the list again', async () => {
        const port = await freePort();
        const { ask } = bridgeTo(port);
        await ask(INITIALIZE);
        const server = await startApp(port);
        const [changed, answer] = await ask(call('app_status'));
        expect(changed.method).toBe('notifications/tools/list_changed');
        expect(answer.result.content[0].text).toContain('running and connected');
        expect(toolNames((await ask(LIST))[0])).toEqual(['db_stats']);
        await server.stop();
        expect(toolNames((await ask(LIST))[0])).toEqual(['app_status']);
    });

    it('says that the app is closed on the first status call after it closed', async () => {
        const port = await freePort();
        const server = await startApp(port);
        const { ask } = bridgeTo(port);
        await ask(INITIALIZE);
        expect((await ask(call('app_status')))[0].result.content[0].text).toContain('running and connected');
        await server.stop();
        expect((await ask(call('app_status')))[0].result.content[0].text).toBe(CLOSED);
    });

    it('does not take another program on the port for the app', async () => {
        const fetch = async () => new Response('<h1>hello</h1>', { status: 200 });
        const sent = [];
        await createBridge({ port: 1234, token: 't', send: (m) => sent.push(m), fetch }).handle(INITIALIZE);
        expect(sent[0].result.instructions).toContain('did not answer like AI Model DB');
    });
});

it('reads its settings, and takes an unfilled placeholder as empty', () => {
    expect(readSettings({ AI_MODEL_DB_TOKEN: ' abc ', AI_MODEL_DB_PORT: '5000' })).toEqual({ token: 'abc', port: 5000 });
    expect(readSettings({ AI_MODEL_DB_TOKEN: '${user_config.token}', AI_MODEL_DB_PORT: '${user_config.port}' })).toEqual({ token: '', port: 47821 });
    expect(readSettings({ AI_MODEL_DB_PORT: '99999' }).port).toBe(47821);
});

it('runs as a program: one JSON line in, one out, and it ends with its input', async () => {
    const child = spawn(process.execPath, ['mcp-bridge/server/index.js'], { env: { ...process.env, AI_MODEL_DB_TOKEN: 'secret-token', AI_MODEL_DB_PORT: String(await freePort()) } });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.stdin.end(`${JSON.stringify(INITIALIZE)}\nnot json\n${JSON.stringify(LIST)}\n`);
    expect(await new Promise((resolve) => { child.on('close', resolve); })).toBe(0);
    const messages = out.trim().split('\n').map((line) => JSON.parse(line));
    expect(messages.map((m) => m.id ?? m.error.code).sort()).toEqual([-32700, 1, 2]);
    expect(out + err).not.toContain('secret-token');
});

it('has the same version in the code, the manifest and the registry entry', () => {
    const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(read('mcp-bridge/manifest.json').version).toBe(VERSION);
    const entry = read('mcp-bridge/server.json');
    expect(entry.version).toBe(VERSION);
    expect(entry.packages[0].identifier).toContain(`/mcp-bridge-v${VERSION}/`);
    expect(entry.description.length).toBeLessThanOrEqual(100); // the registry refuses a longer one
});
