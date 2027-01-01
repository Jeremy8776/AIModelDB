import { describe, expect, it } from 'vitest';
import { server } from '../services/mcp/agentFixtures.test-utils';
import type { MCPServer } from '../types';
import { appendMCPServers } from './entityMerge';
import { withTellingName } from './mcpName';
import { isDeprecated, verifiedBy, withoutDeleted } from './mcpStatus';

describe('withoutDeleted', () => {
    it('removes what only the registry listed, and marks what the user or another source keeps', () => {
        const list = [
            server({ id: 'gone' }), server({ id: 'live' }), server({ id: 'fav', isFavorite: true, namespaceVerified: true }),
            server({ id: 'edited', editedFields: ['name'] }), server({ id: 'listed', source: 'mcp-registry, docker' }),
        ];
        const left = withoutDeleted(list, ['GONE', 'fav', 'edited', 'listed']);
        expect(left.map(s => [s.id, isDeprecated(s)])).toEqual([['live', false], ['fav', true], ['edited', true], ['listed', true]]);
        expect(verifiedBy(left[1])).toEqual([]);
    });

    it('finds a server that was stored from another source first, by its registry id', () => {
        const [left] = withoutDeleted([server({ id: 'npm:@acme/fs', mergedIds: ['io.github.acme/fs'], source: 'npm, mcp-registry' })], ['io.github.Acme/fs']);
        expect(isDeprecated(left)).toBe(true);
    });

    describe('a server that its publisher renamed', () => {
        const entry = (id: string) => server({ id, packages: [{ registryType: 'npm', identifier: '@acme/fs' }] });
        const [OLD, NEW] = ['io.github.acme/fs', 'com.acme/fs'];
        const join = (...entries: MCPServer[]) => entries.reduce<MCPServer[]>((list, next) => appendMCPServers(list, [next]), []);

        it.each([[OLD, NEW], [NEW, OLD]])('stays under its new id (%s stored first)', (first, second) => {
            const joined = join(entry(first), entry(second));
            expect(joined).toHaveLength(1);
            const left = withoutDeleted(joined, [OLD]);
            expect(left.map(s => [s.id, s.mergedIds, isDeprecated(s)])).toEqual([[NEW, undefined, false]]);
            expect(withoutDeleted(left, [NEW])).toEqual([]);
        });

        it('goes when the registry deleted both entries', () => {
            expect(withoutDeleted(join(entry(OLD), entry(NEW)), [OLD, NEW])).toEqual([]);
        });

        it('is not marked as withdrawn when another source lists it too, until the new entry goes', () => {
            const npm = { ...entry('io.npm.acme/fs'), source: 'npm' };
            const [left] = withoutDeleted(join(npm, entry(OLD), entry(NEW)), [OLD]);
            expect([left.id, left.mergedIds, isDeprecated(left)]).toEqual([npm.id, [NEW], false]);
            expect(isDeprecated(withoutDeleted([left], [NEW])[0])).toBe(true);
        });
    });
});

describe('withTellingName', () => {
    const name = (value: string, over = {}) => withTellingName(server({ name: value, ...over })).name;
    it('names a bare "mcp" after its repository, or after its id', () => {
        expect(name('mcp')).toBe('acme/fs');
        expect(name('MCP Server', { repository: null })).toBe('acme/fs');
        expect(name('mcp', { repository: null, id: 'com.stripe/mcp' })).toBe('com.stripe/mcp');
    });
    it('leaves real names and hand edits', () => {
        expect(name('MCP Inspector')).toBe('MCP Inspector');
        expect(name('mcp', { editedFields: ['name'] })).toBe('mcp');
    });
    it('applies to records that a sync brings in', () => {
        expect(appendMCPServers([], [server({ name: 'mcp-server' })])[0].name).toBe('acme/fs');
    });
});
