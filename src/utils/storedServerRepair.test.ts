import { describe, expect, it } from 'vitest';
import type { MCPServer } from '../types';
import { mergeMCPRecords } from './entityMerge';
import { withoutClosedServices } from './storedServerRepair';

const remote = (url: string) => ({ type: 'streamable-http' as const, url });
const DEAD = remote('https://server.smithery.ai/@acme/search/mcp');
const LIVE = remote('https://mcp.acme.test/mcp');
const server = (over: Partial<MCPServer>): MCPServer => ({
    id: 'io.acme/search', name: 'Search', source: 'mcp-registry', tags: [], namespaceVerified: false, imageVerified: false, ...over,
} as MCPServer);

describe('withoutClosedServices', () => {
    it('drops what only Smithery listed, unless the user marked or edited it', () => {
        const only = server({ source: 'smithery' });
        expect(withoutClosedServices([only])).toEqual([]);
        expect(withoutClosedServices([{ ...only, isFavorite: true }])).toHaveLength(1);
        expect(withoutClosedServices([{ ...only, editedFields: ['name'] }])).toHaveLength(1);
    });

    it('takes the dead address and the credit off other servers', () => {
        const [fixed] = withoutClosedServices([server({ source: 'mcp-registry, smithery', remotes: [DEAD, LIVE] })]);
        expect(fixed).toMatchObject({ source: 'mcp-registry', remotes: [LIVE] });
    });

    it('returns an untouched server as the same object', () => {
        const fine = server({ remotes: [LIVE] });
        expect(withoutClosedServices([fine])[0]).toBe(fine);
    });
});

describe('a server whose address changed', () => {
    const moved = remote('https://new.acme.test/mcp');

    it('loses the old address when the same source sends the new one', () => {
        expect(mergeMCPRecords(server({ remotes: [LIVE] }), server({ remotes: [moved] })).remotes).toEqual([moved]);
    });

    it('keeps its addresses when the same source sends none', () => {
        expect(mergeMCPRecords(server({ remotes: [LIVE] }), server({})).remotes).toEqual([LIVE]);
        expect(mergeMCPRecords(server({ remotes: [LIVE] }), server({ remotes: [] })).remotes).toEqual([LIVE]);
    });

    it('keeps both addresses when two entries of one source are joined', () => {
        expect(mergeMCPRecords(server({ remotes: [LIVE] }), server({ id: 'io.acme/search-eu', remotes: [moved] })).remotes).toEqual([LIVE, moved]);
    });

    it('keeps the addresses that another source or the user gave', () => {
        expect(mergeMCPRecords(server({ remotes: [LIVE] }), server({ source: 'docker', remotes: [moved] })).remotes).toEqual([LIVE, moved]);
        expect(mergeMCPRecords(server({ remotes: [LIVE], editedFields: ['remotes'] }), server({ remotes: [moved] })).remotes).toEqual([LIVE]);
    });
});
