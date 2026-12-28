import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendMCPServers } from '../../../../utils/entityMerge';
import { fetchMCPServersFromPulse, mapPulseEntry, PulseEntry } from './pulsemcp';

const NOTICE = 'Available with a PulseMCP API key: https://www.pulsemcp.com/api';
const entry = (name: string): PulseEntry => ({
    data: { name, title: 'Postgres', version: '0.0.0', description: 'Read-only…', repository: { url: 'https://github.com/a/b', source: 'github' } },
    extensions: {
        'com.pulsemcp/server': { name: 'Postgres', description: 'Read-only queries, in full.', isVerified: NOTICE, visitorsEstimateTotal: NOTICE } as never,
        'com.pulsemcp/source': { listingUrl: 'https://www.pulsemcp.com/servers/a-b' },
    },
});
afterEach(() => vi.unstubAllGlobals());

describe('mapPulseEntry', () => {
    it('takes the full description, and never stores the paid-plan notice', () => {
        const server = mapPulseEntry(entry('com.pulsemcp.mirror/a-b'))!;
        expect(server).toMatchObject({
            id: 'com.pulsemcp.mirror/a-b', name: 'Postgres', description: 'Read-only queries, in full.', version: null,
            directoryVerified: false, downloads: null, websiteUrl: 'https://www.pulsemcp.com/servers/a-b',
        });
        expect(JSON.stringify(server)).not.toContain('API key');
    });

    it('reads the package and remote spellings the app does not store, so that no server is dropped', () => {
        const base = entry('x/one');
        const server = mapPulseEntry({ ...base, data: {
            ...base.data!,
            remotes: [{ url: 'https://a.test/mcp', transportType: 'sse' }, { url: 'https://b.test/mcp', transport: 'http' }],
            packages: [{ registryType: 'npm', identifier: 'x', runtimeHint: 'npx' }, { registryType: 'mcpb', identifier: 'y.mcpb' }, { identifier: 'no-type' } as never],
        } })!;
        expect(server.remotes?.map(remote => remote.type)).toEqual(['sse', 'streamable-http']);
        expect(server.packages?.map(pkg => [pkg.registryType, pkg.runtimeHint])).toEqual([['npm', 'node'], ['other', null]]);
        expect(appendMCPServers([], [server])).toHaveLength(1);
    });

    it('tolerates packages and remotes that are not lists', () => {
        const base = entry('x/one');
        const server = mapPulseEntry({ ...base, data: { ...base.data!, packages: {} as never, remotes: 'https://a.test' as never } })!;
        expect(server).toMatchObject({ id: 'x/one', packages: undefined, remotes: undefined });
    });

    it('skips an entry without a server document', () => {
        expect(mapPulseEntry({ extensions: {} })).toBeNull();
    });
});

describe('fetchMCPServersFromPulse', () => {
    const part = (n: number) => `https://www.pulsemcp.com/catalog/global/${n}.json`;
    /** A catalogue with one part file for each list of entries. */
    const stubCatalogue = (...lists: PulseEntry[][]) => vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({
        entries: url.endsWith('/global.json') ? lists.map((_, n) => ({ url: part(n) })) : lists[Number(url.match(/(\d+)\.json$/)![1])],
    }))));

    it('leaves out one entry it cannot read, and keeps the rest', async () => {
        const odd = entry('x/odd');
        stubCatalogue([entry('x/one'), { ...odd, data: { ...odd.data!, repository: { url: 'https://github.com/a/b', subfolder: 5 as never } } }, entry('x/two')]);
        const onWarning = vi.fn();
        expect((await fetchMCPServersFromPulse({ onWarning })).map(server => server.id)).toEqual(['x/one', 'x/two']);
        expect(onWarning).toHaveBeenCalledWith('1 entry could not be read and was left out.');
    });

    it('counts an entry that the merge would drop for a wrong type', async () => {
        const [title, text] = [entry('x/title'), entry('x/text')];
        stubCatalogue([entry('x/one'), { ...title, data: { ...title.data!, title: 5 as never } }, { data: { ...text.data!, description: { a: 1 } as never } }]);
        const onWarning = vi.fn();
        const found = await fetchMCPServersFromPulse({ onWarning });
        expect(found.map(server => server.id)).toEqual(['x/one']);
        expect(appendMCPServers([], found)).toHaveLength(1);
        expect(onWarning).toHaveBeenCalledWith('2 entries could not be read and were left out.');
    });

    it('logs that the list is partial at the cap, and only then', async () => {
        const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => entry(`x/s${from + i}`));
        const onWarning = vi.fn();
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        stubCatalogue(many(0, 5000), [], [], many(5000, 1));
        expect(await fetchMCPServersFromPulse({ onWarning })).toHaveLength(5000);
        expect(info).toHaveBeenCalledWith(expect.stringMatching(/more than the 5,000 servers/));
        info.mockClear();
        stubCatalogue(many(0, 5001));
        expect(await fetchMCPServersFromPulse({ onWarning })).toHaveLength(5000);
        expect(info).toHaveBeenCalledOnce();
        info.mockClear();
        stubCatalogue(many(0, 5000));
        await fetchMCPServersFromPulse({ onWarning });
        expect(info).not.toHaveBeenCalled();
        expect(onWarning).not.toHaveBeenCalled();
        info.mockRestore();
    });

    it('reads only the parts on its own address, and reports one that fails', async () => {
        const fetchMock = vi.fn(async (url: string) => {
            if (url.endsWith('/global.json')) return new Response(JSON.stringify({ entries: [{ url: part(0) }, { url: part(1) }, { url: 'https://evil.test/2.json' }] }));
            if (url === part(1)) return new Response('', { status: 500 });
            return new Response(JSON.stringify({ entries: [entry('x/one'), entry('x/two'), entry('x/one')] }));
        });
        vi.stubGlobal('fetch', fetchMock);
        const onWarning = vi.fn();
        expect((await fetchMCPServersFromPulse({ onWarning })).map(server => server.id)).toEqual(['x/one', 'x/two']);
        expect(onWarning).toHaveBeenCalled();
        expect(fetchMock.mock.calls.some(([url]) => url.includes('evil'))).toBe(false);
    });
});
