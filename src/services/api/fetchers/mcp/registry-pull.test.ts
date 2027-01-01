import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../../mcp/agentFixtures.test-utils';
import { MAIN_VENDORS } from '../../../sources/mainVendors';
import { pullOfficialRegistry, registrySearchWord, searchOfficialRegistry } from './registry-pull';

const OFFICIAL = 'io.modelcontextprotocol.registry/official';
const entry = (name: string, over: { status?: string; publishedAt?: string; repo?: string; bare?: boolean } = {}) => ({
    server: {
        name, description: 'd', version: '1.0.0',
        ...(over.repo ? { repository: { url: over.repo, source: 'github' } } : {}),
        ...(over.bare ? {} : { remotes: [{ type: 'streamable-http', url: `https://mcp.test/${name}` }] }),
    },
    _meta: { [OFFICIAL]: { status: over.status ?? 'active', publishedAt: over.publishedAt ?? '2027-01-01T00:00:00Z' } },
});
const reply = (rows: object[], nextCursor?: string) => new Response(JSON.stringify({ servers: rows, metadata: nextCursor ? { nextCursor } : {} }));

let asked: URLSearchParams[] = [];
/** `answer` gets the query of each request. */
function registry(answer: (query: URLSearchParams) => Response) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const query = new URL(url).searchParams;
        asked.push(query);
        return answer(query);
    }));
}
beforeEach(() => { asked = []; vi.useFakeTimers({ now: Date.parse('2027-01-10T00:00:00Z'), toFake: ['Date'] }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const pull = async (options: Partial<Parameters<typeof pullOfficialRegistry>[0]> = {}) => {
    const got: string[] = [];
    const result = await pullOfficialRegistry({ stored: [], updatedSince: '2027-01-09T00:00:00.000Z', onPage: page => got.push(...page.map(s => s.id)), ...options });
    return { ...result, got };
};

describe('pullOfficialRegistry', () => {
    it('reads the main vendors on a full pull only, and keeps to their own namespace', async () => {
        registry(query => reply(query.get('search') === 'com.stripe/' ? [entry('com.stripe/mcp'), entry('io.github.fake/com.stripe')] : []));
        expect((await pull({ updatedSince: undefined })).got).toEqual(['com.stripe/mcp']);
        expect(asked.filter(query => query.has('search'))).toHaveLength(MAIN_VENDORS.length);
        asked = [];
        await pull();
        expect(asked.map(query => query.get('search'))).toEqual([null]);
    });

    it('reads the whole gap since the last pull, and three days on a first one', async () => {
        registry(() => reply([]));
        const since = async (options: Parameters<typeof pull>[0]) => {
            asked = [];
            await pull({ updatedSince: undefined, ...options });
            return asked.find(query => query.has('updated_since'))!.get('updated_since');
        };
        expect(await since({})).toBe('2027-01-07T00:00:00.000Z');
        expect(await since({ lastPull: '2026-12-20T00:00:00.000Z' })).toBe('2026-12-20T00:00:00.000Z');
        expect(await since({ lastPull: '2027-01-09T00:00:00.000Z' })).toBe('2027-01-07T00:00:00.000Z');
        // A restored backup: the newest date the registry gave, less a day.
        const backup = [server({ source: 'npm', updatedAt: '2027-01-06T00:00:00Z' }), server({ updatedAt: '2027-01-06T00:00:00Z', _meta: { [OFFICIAL]: { updatedAt: '2026-11-02T00:00:00Z' } } })];
        expect(await since({ stored: backup })).toBe('2026-11-01T00:00:00.000Z');
    });

    it('reads every page of changes', async () => {
        registry(query => (query.get('cursor') ? reply([entry('b/two')]) : reply([entry('a/one')], 'next')));
        const result = await pull({ updatedSince: '2026-12-01T00:00:00.000Z' });
        expect(result).toMatchObject({ complete: true, warnings: [] });
        expect(result.got.sort()).toEqual(['a/one', 'b/two']);
        expect(asked.map(query => query.get('updated_since'))).toEqual(['2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z']);
        expect(asked.every(query => query.get('version') === 'latest')).toBe(true);
    });

    it('always updates stored servers, and takes a few new ones for each publisher, newest first', async () => {
        const many = Array.from({ length: 8 }, (_, i) => entry(`bulk/s${i}`, { publishedAt: `2027-01-0${i + 1}T00:00:00Z` }));
        registry(() => reply([
            entry('a/stored', { bare: true }), entry('b/listed', { bare: true, repo: 'https://github.com/acme/tool' }),
            entry('c/empty', { bare: true }), entry('c/old', { status: 'deprecated' }), ...many,
        ]));
        const { got } = await pull({ stored: [server({ id: 'a/stored', source: 'mcp-registry' }), server({ id: 'x', source: 'awesome-mcp', repository: { url: 'https://github.com/acme/tool', source: 'github' } })] });
        expect(got).toEqual(['a/stored', 'b/listed', 'bulk/s7', 'bulk/s6', 'bulk/s5', 'bulk/s4', 'bulk/s3']);
    });

    it('reports deleted servers and never lists them', async () => {
        registry(() => reply([entry('a/gone', { status: 'deleted' })]));
        expect(await pull()).toMatchObject({ deleted: ['a/gone'], got: [] });
    });

    it('is not complete when vendors did not answer, and fails when the changes cannot be read', async () => {
        registry(query => (query.has('search') ? new Response('', { status: 404 }) : reply([])));
        const result = await pull({ updatedSince: undefined });
        expect(result.complete).toBe(false);
        expect(result.warnings[0]).toMatch(/main vendors/);
        registry(() => new Response('{}'));
        await expect(pull()).rejects.toThrow(/format/);
    });
});

describe('searchOfficialRegistry', () => {
    it('asks for the publisher and the name, and applies every word of the query', async () => {
        registry(query => reply(query.get('search') === '.stripe/' ? [entry('com.stripe/mcp')] : [entry('a/stripe-copy'), entry('com.stripe/mcp'), entry('b/stripe-pay', { status: 'deleted' })], 'next'));
        const all = await searchOfficialRegistry('stripe');
        expect(all.servers.map(s => s.id)).toEqual(['com.stripe/mcp', 'a/stripe-copy']);
        expect(all.more).toBe(true);
        expect((await searchOfficialRegistry('copy stripe')).servers.map(s => s.id)).toEqual(['a/stripe-copy']);
    });

    it('needs a word of three letters, and ignores filters', () => {
        expect(registrySearchWord('ab tag:web')).toBeNull();
        expect(registrySearchWord('my postgres is:favorite')).toBe('postgres');
    });
});
