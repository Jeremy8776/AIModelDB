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

    it('skips an entry without a server document', () => {
        expect(mapPulseEntry({ extensions: {} })).toBeNull();
    });
});

describe('fetchMCPServersFromPulse', () => {
    it('reads only the parts on its own address, and reports one that fails', async () => {
        const part = (n: number) => `https://www.pulsemcp.com/catalog/global/${n}.json`;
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
