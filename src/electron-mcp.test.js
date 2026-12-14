import { describe, expect, it, vi } from 'vitest';
import { handleMessage, LATEST_PROTOCOL_VERSION } from '../electron/mcp/protocol.js';
import { checkRequest, tokensMatch } from '../electron/mcp/http-server.js';
import { TOOLS, DOMAINS as TOOL_DOMAINS } from '../electron/mcp/tools.js';
import { DOMAINS } from './types';
import { AGENT_TOOL_NAMES } from './services/mcp/agentTools';
import { BRIDGE_TOOL_NAMES } from './services/mcp/agentReviewTool';
import { claudeCodeCommand, maskToken, mcpServersJson } from './utils/mcpClientConfig';

const ctx = (callTool = vi.fn()) => ({
    serverInfo: { name: 'ai-model-db', version: 'test' },
    tools: TOOLS,
    callTool,
});

describe('MCP protocol', () => {
    it('answers initialize with the requested version when supported', async () => {
        const res = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, ctx());
        expect(res.result.protocolVersion).toBe('2025-03-26');
        expect(res.result.capabilities.tools).toBeDefined();
        expect(res.result.serverInfo.name).toBe('ai-model-db');
    });

    it('falls back to the latest version for an unknown one', async () => {
        const res = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, ctx());
        expect(res.result.protocolVersion).toBe(LATEST_PROTOCOL_VERSION);
    });

    it('returns null for notifications', async () => {
        expect(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx())).toBeNull();
    });

    it('lists the tools', async () => {
        const res = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, ctx());
        expect(res.result.tools.map(t => t.name)).toContain('enrich_model');
    });

    it('wraps a tool value as text and structured content', async () => {
        const callTool = vi.fn().mockResolvedValue({ models: 3 });
        const res = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'db_stats', arguments: {} } }, ctx(callTool));
        expect(callTool).toHaveBeenCalledWith('db_stats', {});
        expect(res.result.isError).toBe(false);
        expect(res.result.structuredContent).toEqual({ models: 3 });
        expect(JSON.parse(res.result.content[0].text)).toEqual({ models: 3 });
    });

    it('turns a thrown tool error into an isError result the agent can read', async () => {
        const callTool = vi.fn().mockRejectedValue(new Error('No model with id "x".'));
        const res = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_model', arguments: { id: 'x' } } }, ctx(callTool));
        expect(res.result.isError).toBe(true);
        expect(res.result.content[0].text).toContain('No model');
    });

    it('rejects unknown tools and methods, and batches', async () => {
        const unknownTool = await handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'rm_rf' } }, ctx());
        expect(unknownTool.error.code).toBe(-32602);
        const unknownMethod = await handleMessage({ jsonrpc: '2.0', id: 6, method: 'completion/complete' }, ctx());
        expect(unknownMethod.error.code).toBe(-32601);
        const batch = await handleMessage([{ jsonrpc: '2.0', id: 7, method: 'ping' }], ctx());
        expect(batch.error.code).toBe(-32600);
    });
});

describe('MCP HTTP request checks', () => {
    const opts = { port: 47821, isValidToken: (t) => tokensMatch(t, 'secret-token') };
    const req = ({ headers = {}, ...rest } = {}) => ({
        method: 'POST',
        url: '/mcp',
        ...rest,
        headers: { host: '127.0.0.1:47821', authorization: 'Bearer secret-token', ...headers },
    });

    it('accepts a correct request', () => {
        expect(checkRequest(req(), opts)).toEqual({ ok: true, route: 'mcp' });
        expect(checkRequest(req({ headers: { host: 'localhost:47821' } }), opts)).toEqual({ ok: true, route: 'mcp' });
    });

    it('refuses browser requests, which carry an Origin', () => {
        expect(checkRequest(req({ headers: { origin: 'https://evil.example' } }), opts).status).toBe(403);
    });

    it('refuses a rebound Host header', () => {
        expect(checkRequest(req({ headers: { host: 'evil.example:47821' } }), opts).status).toBe(403);
    });

    it('refuses a missing or wrong token', () => {
        expect(checkRequest(req({ headers: { authorization: '' } }), opts).status).toBe(401);
        expect(checkRequest(req({ headers: { authorization: 'Bearer nope' } }), opts).status).toBe(401);
    });

    it('checks the token before revealing which methods exist', () => {
        expect(checkRequest(req({ method: 'GET', headers: { authorization: '' } }), opts).status).toBe(401);
        expect(checkRequest(req({ method: 'GET' }), opts).status).toBe(405);
    });

    it('only serves /mcp and the OAuth endpoints', () => {
        expect(checkRequest(req({ url: '/other' }), opts).status).toBe(404);
        expect(checkRequest(req({ url: '/token', headers: { authorization: '' } }), opts)).toEqual({ ok: true, route: 'oauth' });
    });

    it('still applies the Origin and Host checks to the OAuth endpoints', () => {
        expect(checkRequest(req({ url: '/register', headers: { origin: 'https://evil.example' } }), opts).status).toBe(403);
        expect(checkRequest(req({ url: '/authorize', headers: { host: 'evil.example:47821' } }), opts).status).toBe(403);
    });

    it('never matches an empty expected token', () => {
        expect(tokensMatch('', '')).toBe(false);
    });
});

describe('MCP tool declarations', () => {
    it('declares exactly the tools the renderer implements', () => {
        expect(TOOLS.map(t => t.name).sort()).toEqual([...AGENT_TOOL_NAMES, ...BRIDGE_TOOL_NAMES].sort());
    });

    it('uses the same domain list as the app', () => {
        expect([...TOOL_DOMAINS].sort()).toEqual([...DOMAINS].sort());
    });

    it('declares the bounds the validators enforce', () => {
        const props = (name) => TOOLS.find(t => t.name === name).inputSchema.properties;
        const model = props('enrich_model').fields.properties;
        expect(model.pricing.items.properties.input.minimum).toBe(0);
        expect(model.provider.maxLength).toBe(200);
        expect(model.release_date.pattern).toBe('^\\d{4}-\\d{2}-\\d{2}$');
        expect(props('add_model').domain.enum).not.toContain('Vision');
        const server = props('enrich_mcp_server').fields.properties;
        expect(server.capabilities.maxItems).toBe(10);
        expect(server.updated_at.pattern).toBeDefined();
        expect(props('enrich_skill').fields.properties.runtimes.maxItems).toBe(10);
        expect(TOOLS.find(t => t.name === 'find_incomplete_models').description).toContain('provider');
    });
});

describe('client config snippets', () => {
    it('builds the Claude Code command and the mcpServers JSON', () => {
        const url = 'http://127.0.0.1:47821/mcp';
        expect(claudeCodeCommand(url, 'abc')).toBe('claude mcp add --transport http ai-model-db http://127.0.0.1:47821/mcp --header "Authorization: Bearer abc"');
        expect(JSON.parse(mcpServersJson(url, 'abc'))).toEqual({
            mcpServers: { 'ai-model-db': { type: 'http', url, headers: { Authorization: 'Bearer abc' } } },
        });
    });

    it('masks all but the last four characters', () => {
        expect(maskToken('abcdefghij')).toBe('••••••••••••ghij');
    });
});
