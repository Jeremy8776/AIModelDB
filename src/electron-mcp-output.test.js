import { describe, expect, it, vi } from 'vitest';
import { handleMessage, toolResult, READ_ONLY_MESSAGE, APPROVE_REFUSED_MESSAGE } from '../electron/mcp/protocol.js';
import { TOOLS, WRITE_TOOLS } from '../electron/mcp/tools.js';
import { OUTPUT_FIELDS } from '../electron/mcp/output-schemas.js';
import { resourceUri as mainResourceUri } from '../electron/mcp/resources.js';
import { resourceUri } from './services/mcp/agentResources';
import { toMarkdown } from '../electron/mcp/markdown.js';
import { getPrompt, PROMPTS } from '../electron/mcp/prompts.js';
import { VIEWS, UI_MIME, clientSupportsUi } from '../electron/mcp/views.js';
import { cleanAccess, cleanOutput } from '../electron/mcp/index.js';
import { runAgentTool } from './services/mcp/agentTools';
import { BRIDGE_TOOL_NAMES } from './services/mcp/agentReviewTool';
import { buildPendingChange, queuedValue } from './services/mcp/agentReview';
import { MODEL_ROW_FIELDS } from './services/mcp/agentRows';
import { completeModel, EVIDENCE, model, server, skill } from './services/mcp/agentFixtures.test-utils';

/** Minimal JSON Schema check for the keywords output-schemas.js uses. Returns a list of problems. */
function check(schema, value, path = '$') {
    const problems = [];
    const types = schema.type ? [].concat(schema.type) : null;
    const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
    if (types) {
        const actual = typeOf(value);
        const ok = types.includes(actual) || (actual === 'integer' && types.includes('number'));
        if (!ok) return [`${path}: ${actual} is not ${types.join('|')}`];
    }
    if (schema.enum && !schema.enum.includes(value)) problems.push(`${path}: ${value} not in enum`);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const key of schema.required || []) if (!(key in value)) problems.push(`${path}.${key}: required`);
        for (const [key, v] of Object.entries(value)) {
            if (schema.properties && schema.properties[key]) problems.push(...check(schema.properties[key], v, `${path}.${key}`));
            else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') problems.push(...check(schema.additionalProperties, v, `${path}.${key}`));
        }
    }
    if (Array.isArray(value) && schema.items) value.forEach((v, i) => problems.push(...check(schema.items, v, `${path}[${i}]`)));
    return problems;
}

const data = () => ({ models: [model(), completeModel()], servers: [server()], skills: [skill()] });
const schemaOf = (name) => TOOLS.find(t => t.name === name).outputSchema;

const CALLS = [
    ['db_stats', {}],
    ['search_models', {}],
    ['find_incomplete_models', {}],
    ['get_model', { id: 'hf-llama' }],
    ['compare_models', { ids: ['hf-llama', 'or-claude'] }],
    ['search_mcp_servers', {}],
    ['get_mcp_server', { id: 'io.github.acme/fs' }],
    ['get_install_config', { id: 'io.github.acme/fs', client: 'vscode' }],
    ['search_skills', {}],
    ['get_skill', { id: 'anthropic/skills/pdf' }],
    ['enrich_model', { id: 'hf-llama', evidence_url: EVIDENCE, fields: { parameters: '8B' } }],
    ['add_model', { name: 'New', domain: 'LLM', evidence_url: EVIDENCE }],
    ['enrich_mcp_server', { id: 'io.github.acme/fs', evidence_url: EVIDENCE, fields: { version: '1' } }],
    ['add_mcp_server', { name: 'New', description: 'd', evidence_url: EVIDENCE }],
    ['enrich_skill', { id: 'anthropic/skills/pdf', evidence_url: EVIDENCE, fields: { family: 'docs' } }],
    ['get_validation_queue', {}],
    ['submit_validation', { kind: 'model', id: 'hf-llama', verdict: 'confirmed', evidence_url: EVIDENCE }],
];

describe('output schemas', () => {
    it('every tool declares an object outputSchema, and every tool is exercised here', () => {
        for (const tool of TOOLS) expect(tool.outputSchema?.type, tool.name).toBe('object');
        expect([...CALLS.map(([name]) => name), ...BRIDGE_TOOL_NAMES].sort()).toEqual(TOOLS.map(t => t.name).sort());
    });

    it.each(['compact', 'full'])('real results match their schema (%s rows)', (detail) => {
        for (const [name, args] of CALLS) {
            const { value } = runAgentTool(name, args, data(), { output: { detail } });
            expect(check(schemaOf(name), value), name).toEqual([]);
        }
    });

    it('chosen fields still match, and id and name always stay', () => {
        const { value } = runAgentTool('search_models', {}, data(), { output: { fields: ['license'] } });
        expect(Object.keys(value.items[0]).sort()).toEqual(['id', 'license', 'name']);
        expect(check(schemaOf('search_models'), value)).toEqual([]);
    });

    it('a queued write still matches its schema', () => {
        const queued = { id: 'hf-llama', changed: ['parameters'], kept_user_edits: [], status: 'queued_for_review', review_id: 'r', would_change: ['parameters'], note: 'n' };
        expect(check(schemaOf('enrich_model'), queued)).toEqual([]);
    });

    it('a queued write with the review view\'s details matches its schema', () => {
        const args = { id: 'hf-llama', evidence_url: EVIDENCE, fields: { parameters: '8B' } };
        const result = runAgentTool('enrich_model', args, data());
        const change = buildPendingChange({ id: 'r1', tool: 'enrich_model', args, result, data: data(), client: 'Claude' });
        const value = { ...result.value, ...queuedValue(change, true) };
        expect(check(schemaOf('enrich_model'), value)).toEqual([]);
        expect(value.review).toMatchObject({ type: 'edit', record_name: 'Llama 3 8B', approve_in_chat: true, client: 'Claude' });
        expect(check(schemaOf('review_change'), { review_id: 'r1', id: 'hf-llama', status: 'approved' })).toEqual([]);
    });

    it('the user-pickable fields are the same on both sides', () => {
        expect([...OUTPUT_FIELDS].sort()).toEqual([...MODEL_ROW_FIELDS].sort());
    });

    it('main and renderer build the same resource URIs', () => {
        for (const kind of ['model', 'mcp_server', 'skill']) expect(mainResourceUri(kind, 'a/b c')).toBe(resourceUri(kind, 'a/b c'));
    });
});

describe('markdown comparison', () => {
    it('keeps both models when two share a name', () => {
        const text = toMarkdown('compare_models', {
            fields: ['parameters'],
            models: [{ id: 'hf-a', name: 'Llama 3', parameters: '8B' }, { id: 'or-a', name: 'Llama 3', parameters: '70B' }],
        });
        expect(text).toContain('Llama 3 (hf-a)');
        expect(text).toContain('Llama 3 (or-a)');
        expect(text).toContain('| parameters | 8B | 70B |');
    });
});

describe('tool results', () => {
    it('keeps structuredContent as the value and adds resource links, but not to search rows', () => {
        const rows = runAgentTool('search_models', {}, data()).value;
        expect(toolResult('search_models', rows).content).toHaveLength(1);
        const value = runAgentTool('compare_models', { ids: ['hf-llama', 'or-claude'] }, data()).value;
        const result = toolResult('compare_models', value);
        expect(result.content[0].text).not.toContain('\n');
        expect(result.structuredContent).toBe(value);
        expect(JSON.parse(result.content[0].text)).toEqual(value);
        expect(result.content.slice(1)).toEqual([
            { type: 'resource_link', uri: 'aimodeldb://model/hf-llama', name: 'Llama 3 8B', mimeType: 'application/json' },
            { type: 'resource_link', uri: 'aimodeldb://model/or-claude', name: 'Claude Sonnet', mimeType: 'application/json' },
        ]);
    });

    it('links queue rows by their own kind, and skips queued writes', () => {
        const queue = runAgentTool('get_validation_queue', { kind: 'mcp_server' }, data()).value;
        expect(toolResult('get_validation_queue', queue).content[1].uri).toBe('aimodeldb://mcp-server/io.github.acme%2Ffs');
        expect(toolResult('enrich_model', { id: 'x', status: 'queued_for_review' }).content).toHaveLength(1);
    });

    it('writes Markdown when the user picks it, escaping table cells', () => {
        const value = runAgentTool('search_models', {}, { ...data(), models: [model({ name: 'A | B' })] }).value;
        const text = toolResult('search_models', value, { format: 'markdown' }).content[0].text;
        expect(text).toContain('### Models');
        expect(text).toContain('A \\| B');
        expect(toMarkdown('get_validation_queue', runAgentTool('get_validation_queue', {}, data()).value)).toMatch(/submit_validation/);
        expect(toMarkdown('compare_models', runAgentTool('compare_models', { ids: ['hf-llama', 'or-claude'] }, data()).value)).toMatch(/\| field \| Llama 3 8B \| Claude Sonnet \|/);
    });
});

const ctx = (over = {}) => ({
    serverInfo: { name: 'ai-model-db', version: 'test' },
    tools: TOOLS,
    callTool: vi.fn(async (name, args) => runAgentTool(name, args, data()).value),
    ...over,
});
const rpc = (method, params) => ({ jsonrpc: '2.0', id: 1, method, params });

describe('read-only connections', () => {
    it('hide write tools and refuse to run them', async () => {
        const c = ctx({ canWrite: false });
        const list = await handleMessage(rpc('tools/list'), c);
        expect(list.result.tools.some(t => WRITE_TOOLS.has(t.name))).toBe(false);
        const call = await handleMessage(rpc('tools/call', { name: 'enrich_model', arguments: {} }), c);
        expect(call.result).toMatchObject({ isError: true, content: [{ text: READ_ONLY_MESSAGE }] });
        expect(c.callTool).not.toHaveBeenCalled();
    });

    it('still run read tools', async () => {
        const call = await handleMessage(rpc('tools/call', { name: 'db_stats', arguments: {} }), ctx({ canWrite: false }));
        expect(call.result.isError).toBe(false);
    });
});

describe('resources and prompts', () => {
    it('declares the capabilities', async () => {
        const res = await handleMessage(rpc('initialize', { protocolVersion: '2025-11-25' }), ctx());
        expect(res.result.protocolVersion).toBe('2025-11-25');
        expect(Object.keys(res.result.capabilities).sort()).toEqual(['prompts', 'resources', 'tools']);
    });

    it('lists templates, lists and reads records, and answers -32602 for a missing one', async () => {
        const templates = await handleMessage(rpc('resources/templates/list'), ctx());
        expect(templates.result.resourceTemplates.map(t => t.uriTemplate)).toContain('aimodeldb://model/{id}');
        const list = await handleMessage(rpc('resources/list'), ctx());
        expect(list.result.resources).toHaveLength(4);
        const read = await handleMessage(rpc('resources/read', { uri: 'aimodeldb://model/hf-llama' }), ctx());
        expect(JSON.parse(read.result.contents[0].text).id).toBe('hf-llama');
        const missing = await handleMessage(rpc('resources/read', { uri: 'aimodeldb://model/nope' }), ctx());
        expect(missing.error).toMatchObject({ code: -32602, data: { uri: 'aimodeldb://model/nope' } });
        const foreign = await handleMessage(rpc('resources/read', { uri: 'file:///etc/passwd' }), ctx());
        expect(foreign.error.code).toBe(-32602);
    });

    it('lists the prompts and fills them in', async () => {
        const list = await handleMessage(rpc('prompts/list'), ctx());
        expect(list.result.prompts.map(p => p.name)).toEqual(['enrich-gaps', 'validate-licences', 'compare-models']);
        const got = await handleMessage(rpc('prompts/get', { name: 'enrich-gaps', arguments: { domain: 'LLM', count: '999' } }), ctx());
        expect(got.result.messages[0].content.text).toMatch(/up to 50 model records in the LLM domain/);
        expect(getPrompt('validate-licences', {}).messages[0].content.text).toMatch(/submit_validation/);
        expect(getPrompt('enrich-gaps', { domain: '<script>' }).messages[0].content.text).not.toContain('<script>');
    });

    it('refuses an unknown prompt or missing arguments with -32602', async () => {
        expect((await handleMessage(rpc('prompts/get', { name: 'nope' }), ctx())).error.code).toBe(-32602);
        expect((await handleMessage(rpc('prompts/get', { name: 'compare-models', arguments: { models: 'one' } }), ctx())).error.code).toBe(-32602);
        expect(PROMPTS.every(p => /^[a-z-]+$/.test(p.name))).toBe(true);
    });
});

describe('MCP Apps views', () => {
    const uiInit = { capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [UI_MIME] } } } };

    it('detects the extension from initialize params', () => {
        expect(clientSupportsUi(uiInit)).toBe(true);
        expect(clientSupportsUi({ capabilities: {} })).toBe(false);
        expect(clientSupportsUi({ capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/plain'] } } } })).toBe(false);
    });

    it('reports UI support at initialize and links views only for such clients', async () => {
        const onInitialize = vi.fn();
        await handleMessage(rpc('initialize', { ...uiInit, clientInfo: { name: 'Host' } }), ctx({ onInitialize }));
        expect(onInitialize).toHaveBeenCalledWith({ supportsUi: true, clientName: 'Host' });
        const withUi = await handleMessage(rpc('tools/list'), ctx({ supportsUi: true }));
        expect(withUi.result.tools.find(t => t.name === 'get_model')._meta).toEqual({ ui: { resourceUri: 'ui://ai-model-db/model-card' } });
        const without = await handleMessage(rpc('tools/list'), ctx());
        expect(without.result.tools.some(t => t._meta)).toBe(false);
    });

    it('serves each view as one self-contained HTML document', async () => {
        for (const view of VIEWS) {
            const res = await handleMessage(rpc('resources/read', { uri: view.uri }), ctx());
            const [content] = res.result.contents;
            expect(content.mimeType).toBe(UI_MIME);
            expect(content.text.startsWith('<!DOCTYPE html>')).toBe(true);
            expect(content.text).toContain('ui/initialize');
            expect(content.text).not.toContain('AIMDB_SHARED');
            expect(content.text).not.toMatch(/innerHTML|<script src|fetch\(/);
            expect(TOOLS.some(t => view.tools.includes(t.name))).toBe(true);
        }
        expect((await handleMessage(rpc('resources/read', { uri: 'ui://ai-model-db/nope' }), ctx())).error.code).toBe(-32602);
    });

    it('lists the views first for UI clients only', async () => {
        const list = await handleMessage(rpc('resources/list'), ctx({ supportsUi: true }));
        expect(list.result.resources[0].uri).toBe(VIEWS[0].uri);
    });
});

describe('settings cleaning', () => {
    it('drops unknown output values and fields', () => {
        expect(cleanOutput({ format: 'html', detail: 'huge', fields: ['license', 'license', 'password'] })).toEqual({ format: 'json', detail: 'compact', fields: ['license'] });
        expect(cleanOutput(null)).toEqual({ format: 'json', detail: 'compact', fields: [] });
    });

    it('keeps only known access levels', () => {
        expect(cleanAccess({ static: 'read-only', abc: 'admin', ['x'.repeat(200)]: 'read-only' })).toEqual({ static: 'read-only' });
    });
});
