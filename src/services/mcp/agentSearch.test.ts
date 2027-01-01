import { describe, expect, it } from 'vitest';
import type { MCPServer, Model, Skill } from '../../types';
import { model, server, skill } from './agentFixtures.test-utils';
import { runAgentTool } from './agentTools';

const run = (name: string, args: object, lists: { models?: Model[]; servers?: MCPServer[]; skills?: Skill[] }) =>
    runAgentTool(name, args, { models: [], servers: [], skills: [], ...lists }).value as any;
const ids = (value: any) => value.items.map((row: any) => row.id);
const price = (input: number, output: number) => [{ unit: '1M tokens', input, output, currency: 'USD' }] as Model['pricing'];

describe('search_models', () => {
    const models = [
        model({ id: 'cheap', pricing: price(0.2, 0.8), context_window: '200K', tags: ['tool-use'], downloads: 1 }),
        model({ id: 'dear', pricing: price(5, 25), context_window: '1M', tags: ['tools'], downloads: 2, hosting: { weights_available: false, api_available: true, on_premise_friendly: false } }),
        model({ id: 'unpriced', context_window: '300K', downloads: 3 }),
        model({ id: 'small', pricing: price(0.1, 0.1), context_window: '8K', downloads: 4 }),
    ];

    it('filters by price and context, and counts the models that do not say', () => {
        const value = run('search_models', { max_input_price: 1, min_context: 100000 }, { models });
        expect(ids(value)).toEqual(['cheap']);
        expect(value.items[0].price_usd_per_1m).toEqual({ input: 0.2, output: 0.8 });
        expect(value.notes[0]).toMatch(/^1 more models/);
    });

    it('filters by ability and open weights', () => {
        expect(ids(run('search_models', { capabilities: ['tools'] }, { models }))).toEqual(['dear', 'cheap']);
        expect(ids(run('search_models', { capabilities: ['tools'], open_weights: true }, { models }))).toEqual(['cheap']);
    });

    it('sorts by price with unpriced models last', () => {
        const value = run('search_models', { sort: 'price' }, { models });
        expect(ids(value)).toEqual(['small', 'cheap', 'dear', 'unpriced']);
        expect(value.notes[0]).toMatch(/1 of these models/);
    });

    it('counts what a filter in the query leaves out too', () => {
        expect(run('search_models', { query: 'price:<1' }, { models }).notes[0]).toMatch(/^1 more models/);
    });
});

describe('search_mcp_servers', () => {
    const official = (status: string) => ({ 'io.modelcontextprotocol.registry/official': { status } });
    const servers = [
        server({ id: 'a', packages: [{ registryType: 'npm', identifier: 'a', environmentVariables: [{ name: 'K', isRequired: true }] }], namespaceVerified: true }),
        server({ id: 'b', remotes: [{ type: 'sse', url: 'https://b.dev/mcp' }] }),
        server({ id: 'c' }),
        server({ id: 'old', packages: [{ registryType: 'npm', identifier: 'old' }], namespaceVerified: true, _meta: official('deprecated') }),
    ];

    it('says how each server runs, and filters on it', () => {
        expect(run('search_mcp_servers', { runs: 'local' }, { servers }).items[0]).toMatchObject({ id: 'a', runtime: 'node', setup: 'required', verified: ['namespace'] });
        expect(ids(run('search_mcp_servers', { installable: false }, { servers }))).toEqual(['c']);
        expect(ids(run('search_mcp_servers', { setup: 'none' }, { servers }))).toEqual(['b']);
    });

    it('hides deprecated servers with a count, and never calls one verified', () => {
        const value = run('search_mcp_servers', {}, { servers });
        expect(ids(value)).not.toContain('old');
        expect(value.notes[0]).toMatch(/^1 deprecated/);
        const old = run('search_mcp_servers', { include_deprecated: true }, { servers }).items.find((row: any) => row.id === 'old');
        expect(old).toMatchObject({ deprecated: true, verified: [] });
    });
});

it('search_skills filters by source, sorts by date and gives the install command', () => {
    const skills = [
        skill({ id: 'acme/kit', source: 'github-skills', updated_at: '2026-01-01', source_repo: { owner: 'acme', repo: 'kit', path: '' } }),
        skill({ id: 'acme/new', source: 'github-skills', updated_at: '2026-06-01' }),
        skill({}),
    ];
    const value = run('search_skills', { source: 'github-skills', sort: 'updated_at' }, { skills });
    expect(ids(value)).toEqual(['acme/new', 'acme/kit']);
    expect(value.items[1].install_command).toBe('npx skills add acme/kit');
});

describe('get_* records', () => {
    const big = model({ tags: Array.from({ length: 300 }, (_, i) => `t${i}`), description: null, editedFields: ['tags'], source_stats: { a: 1 } as unknown as Model['source_stats'] });

    it('leaves out bookkeeping and empty values, and counts a shortened list', () => {
        const value = run('get_model', { id: big.id }, { models: [big] });
        expect(value).not.toHaveProperty('description');
        expect(value).not.toHaveProperty('editedFields');
        expect(value).not.toHaveProperty('source_stats');
        expect(value.tags).toHaveLength(25);
        expect(value.shortened).toEqual({ tags: 300 });
        expect(value.missing).toContain('description');
    });

    it('gives everything when asked', () => {
        expect(run('get_model', { id: big.id, full: true }, { models: [big] })).toMatchObject({ ...big });
    });
});

it('get_install_config returns text and placeholders, and says when nothing is known', () => {
    const servers = [server({ id: 'io.github.acme/fs', packages: [{ registryType: 'npm', identifier: 'fs', environmentVariables: [{ name: 'API_KEY', isRequired: true }] }] }), server({ id: 'bare' })];
    const value = run('get_install_config', { id: 'io.github.acme/fs', client: 'claude-code' }, { servers });
    expect(value.options[0]).toMatchObject({ format: 'command', fill_in: ['<API_KEY>'], run_command: 'npx -y fs' });
    expect(run('get_install_config', { id: 'bare' }, { servers }).notes.join(' ')).toMatch(/No source says how to run/);
});
