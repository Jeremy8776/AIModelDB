import { describe, it, expect } from 'vitest';
import type { MCPServer } from '../types';
import { filterMcpServers, sortMcpServers, McpFilters } from './mcpListLogic';

const NO_FILTERS: McpFilters = {
  transport: 'all',
  registry: 'all',
  verified: 'all',
  favoritesOnly: false,
  hasPackagesOnly: false,
  hasRemotesOnly: false,
};

const server = (partial: Partial<MCPServer> & { id: string }): MCPServer => ({
  name: partial.id,
  ...partial,
} as MCPServer);

const servers = [
  server({ id: 'io.example/alpha', name: 'Alpha', description: 'Files', remotes: [{ type: 'sse', url: 'https://a.example' }] as MCPServer['remotes'] }),
  server({ id: 'io.example/beta', name: 'Beta', isFavorite: true, packages: [{ registryType: 'npm', identifier: 'beta' }] as MCPServer['packages'] }),
  server({ id: 'io.example/gamma', name: 'Gamma', namespaceVerified: true }),
];

describe('filterMcpServers', () => {
  it('returns everything with no filters and no query', () => {
    expect(filterMcpServers(servers, NO_FILTERS, '  ')).toHaveLength(3);
  });

  it('matches the query on name, description and id, ignoring case', () => {
    expect(filterMcpServers(servers, NO_FILTERS, 'FILES').map(s => s.name)).toEqual(['Alpha']);
    expect(filterMcpServers(servers, NO_FILTERS, 'example/gam').map(s => s.name)).toEqual(['Gamma']);
  });

  it('applies each sidebar filter', () => {
    expect(filterMcpServers(servers, { ...NO_FILTERS, favoritesOnly: true }, '').map(s => s.name)).toEqual(['Beta']);
    expect(filterMcpServers(servers, { ...NO_FILTERS, hasRemotesOnly: true }, '').map(s => s.name)).toEqual(['Alpha']);
    expect(filterMcpServers(servers, { ...NO_FILTERS, hasPackagesOnly: true }, '').map(s => s.name)).toEqual(['Beta']);
    expect(filterMcpServers(servers, { ...NO_FILTERS, transport: 'sse' }, '').map(s => s.name)).toEqual(['Alpha']);
    expect(filterMcpServers(servers, { ...NO_FILTERS, registry: 'npm' }, '').map(s => s.name)).toEqual(['Beta']);
    expect(filterMcpServers(servers, { ...NO_FILTERS, verified: 'namespace' }, '').map(s => s.name)).toEqual(['Gamma']);
  });
});

describe('sortMcpServers', () => {
  it('keeps favourites first in both directions', () => {
    expect(sortMcpServers(servers, 'name', 'asc').map(s => s.name)).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(sortMcpServers(servers, 'name', 'desc').map(s => s.name)).toEqual(['Beta', 'Gamma', 'Alpha']);
  });

  it('sorts by verification strength', () => {
    expect(sortMcpServers(servers, 'verified', 'desc').map(s => s.name)).toEqual(['Beta', 'Gamma', 'Alpha']);
  });

  it('sorts by published date, falling back to updated date', () => {
    const dated = [
      server({ id: 'old', publishedAt: '2024-01-01T00:00:00Z' }),
      server({ id: 'new', updatedAt: '2026-01-01T00:00:00Z' }),
      server({ id: 'none' }),
    ];
    expect(sortMcpServers(dated, 'updatedAt', 'desc').map(s => s.id)).toEqual(['new', 'old', 'none']);
  });

  it('does not change the input array', () => {
    const copy = [...servers];
    sortMcpServers(servers, 'name', 'desc');
    expect(servers).toEqual(copy);
  });
});

describe('transport and setup of servers that only have a package', () => {
    const local = server({ id: 'local', packages: [{ registryType: 'npm', identifier: 'x', transport: { type: 'stdio' } }] });
    const bare = server({ id: 'bare', packages: [], remotes: [] });
    const keyed = server({ id: 'keyed', packages: [{ registryType: 'npm', identifier: 'y', environmentVariables: [{ name: 'KEY', isRequired: true }] }] });

    it('finds stdio servers by their package', () => {
        expect(filterMcpServers([local, bare, keyed], { ...NO_FILTERS, transport: 'stdio' }, '').map(s => s.id)).toEqual(['local']);
    });

    it('sorts an unknown setup last in both directions', () => {
        expect(sortMcpServers([bare, keyed, local], 'setup', 'asc').map(s => s.id)).toEqual(['local', 'keyed', 'bare']);
        expect(sortMcpServers([bare, keyed, local], 'setup', 'desc').map(s => s.id)).toEqual(['keyed', 'local', 'bare']);
    });
});
