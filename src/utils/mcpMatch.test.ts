import { describe, expect, it } from 'vitest';
import type { MCPServer } from '../types';
import { appendMCPServers, mergeMCPRecords, restoreMCPServers } from './entityMerge';
import { matchMCPIndex, MCPMatchIndex } from './mcpMatch';
import { knownIds } from './recordIds';

const REPO = 'https://github.com/modelcontextprotocol/servers';
const server = (id: string, fields: Partial<MCPServer> = {}): MCPServer => ({
    id, name: id.split('/').pop()!, source: 'mcp-registry', repository: { url: REPO, source: 'github' }, packages: [], remotes: [], tags: [],
    isFavorite: false, editedFields: [], _meta: {}, ...fields,
} as unknown as MCPServer);
const npm = (name: string) => server(`npm:${name}`, { name, source: 'npm', packages: [{ registryType: 'npm', identifier: name }] as MCPServer['packages'] });

describe('servers that live in one repository', () => {
    it('stay apart when a package registry lists them', () => {
        const trio = ['@mcp/server-filesystem', '@mcp/server-github', '@mcp/server-git'].map(npm);
        const once = appendMCPServers([], trio);
        expect(once).toHaveLength(3);
        expect(appendMCPServers(once, trio)).toHaveLength(3);
    });

    it('stay apart when the official registry lists them', () => {
        const trio = ['s3-mcp-server', 'lambda-mcp-server', 'core-mcp-server'].map(n => server(`io.github.awslabs/${n}`));
        expect(appendMCPServers([], trio)).toHaveLength(3);
    });

    it('join across sources when the names agree', () => {
        const stored = [server('io.github.x/server-git'), server('io.github.x/server-github')];
        const incoming = server('glama:github', { name: 'GitHub MCP Server', source: 'glama' });
        expect(matchMCPIndex(stored, incoming)).toBe(1);
        expect(appendMCPServers(stored, [incoming])).toHaveLength(2);
    });

    it('do not join when both name a different folder', () => {
        const at = (id: string, source: string, subfolder: string) => server(id, { name: 'files', source, _meta: { 'mcp-registry': { subfolder } } });
        expect(matchMCPIndex([at('a/files', 'mcp-registry', 'src/one')], at('b/files', 'glama', 'src/two'))).toBe(-1);
        expect(matchMCPIndex([at('a/files', 'mcp-registry', 'src/one')], at('b/files', 'glama', './src/one/'))).toBe(0);
    });

    it('give the same answer from the index as from the plain scan', () => {
        const names = ['git', 'github', 'fs', 'files', 'acme', 'acme-fs', 'time'];
        const sources = ['mcp-registry', 'glama', 'npm', 'smithery'];
        const base: MCPServer[] = [];
        const index = new MCPMatchIndex(base);
        for (let i = 0; i < 300; i++) {
            const name = names[(i * 5) % names.length];
            const source = sources[(i * 3 + (i >> 2)) % sources.length];
            const incoming = server(`${source}:${i % 90}`, {
                name: `${name}-server`, source, repository: { url: `https://github.com/acme/${['fs', 'mono'][i % 2]}`, source: 'github' },
                packages: (i % 4 ? [] : [{ registryType: 'npm', identifier: `pkg-${i % 11}` }]) as MCPServer['packages'],
            });
            const plain = matchMCPIndex(base, incoming);
            expect(index.find(base, incoming)).toBe(plain);
            if (plain === -1) base.push(incoming); else base[plain] = mergeMCPRecords(base[plain], incoming);
            index.add(base[plain === -1 ? base.length - 1 : plain], plain === -1 ? base.length - 1 : plain);
        }
        expect(base.length).toBeGreaterThan(10);
    });
});

describe('stored servers', () => {
    it('keep a favourite from either record and every merged id across a restart', () => {
        const merged = mergeMCPRecords(server('a', { isFavorite: false }), server('b', { source: 'glama', isFavorite: true }));
        expect(merged.isFavorite).toBe(true);
        const [restored] = restoreMCPServers([merged]);
        expect(knownIds(restored)).toEqual(['a', 'b']);
        expect(matchMCPIndex([restored], server('B', { source: 'glama', name: 'other', repository: null as never }))).toBe(0);
    });

    it('are not merged again at the start, except exact repeats of an id', () => {
        const twins = [server('a/x', { name: 'x' }), server('b/x', { name: 'x', source: 'glama' })];
        expect(restoreMCPServers([...twins, twins[0]])).toHaveLength(2);
    });
});
