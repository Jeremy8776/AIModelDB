/**
 * Pure filter and sort rules for the MCP servers table.
 *
 * Invariants:
 *  - Favourites always sort first, whatever the sort key or direction. A search by best match is the exception.
 *  - Servers without a release date, or with an unknown setup, sort last in both directions.
 *  - Neither function changes its input array.
 */
import type { MCPServer } from '../types';
import type { MCPTransportFilter, MCPRegistryFilter, MCPVerifiedFilter } from '../components/views/MCPFiltersSidebar';
import type { MATCH } from '../hooks/useListSort';
import { getRuntimeLabel, getSetupRequirement, RUNTIME_SORT_WEIGHT, SETUP_SORT_WEIGHT, transportsOf } from './mcpDisplay';
import { compareNumbers, dateValue } from './compare';
import { isDeprecated, isInstallable } from './mcpStatus';
import { compareTrust } from './mcpTrust';
import { searchRecords, sortByMatch } from './searchMatch';

export const MCP_SORT_KEYS = ['name', 'updatedAt', 'downloads', 'runtime', 'setup', 'verified'] as const;
export type MCPSortKey = typeof MCP_SORT_KEYS[number];

export interface McpFilters {
  transport: MCPTransportFilter;
  registry: MCPRegistryFilter;
  verified: MCPVerifiedFilter;
  favoritesOnly: boolean;
  /** Has a package to run or an endpoint to connect to. */
  installableOnly: boolean;
  /** Servers that their publisher withdrew. Hidden unless asked for; a favourite always shows. */
  showDeprecated: boolean;
  hasPackagesOnly: boolean;
  hasRemotesOnly: boolean;
}

/** Sidebar filters plus the search box (see ./searchMatch). */
export function filterMcpServers(servers: MCPServer[], filters: McpFilters, query: string): MCPServer[] {
  return applyMcpFilters(searchRecords('mcp', servers, query), filters);
}

export function applyMcpFilters(servers: MCPServer[], filters: McpFilters): MCPServer[] {
  return servers.filter(s => {
    if (filters.favoritesOnly && !s.isFavorite) return false;
    if (!filters.showDeprecated && !s.isFavorite && isDeprecated(s)) return false;
    if (filters.installableOnly && !isInstallable(s)) return false;
    if (filters.hasPackagesOnly && !(s.packages && s.packages.length)) return false;
    if (filters.hasRemotesOnly && !(s.remotes && s.remotes.length)) return false;
    if (filters.transport !== 'all' && !transportsOf(s).includes(filters.transport)) return false;
    if (filters.registry !== 'all') {
      const types = (s.packages || []).map(p => p.registryType);
      if (!types.includes(filters.registry as typeof types[number])) return false;
    }
    if (filters.verified === 'namespace' && !s.namespaceVerified) return false;
    if (filters.verified === 'image' && !s.imageVerified) return false;
    if (filters.verified === 'directory' && !s.directoryVerified) return false;
    return true;
  });
}

export function sortMcpServers(servers: MCPServer[], sortKey: MCPSortKey | typeof MATCH, direction: 'asc' | 'desc', query = ''): MCPServer[] {
  if (sortKey === 'match') return sortByMatch('mcp', servers, query);
  const arr = [...servers];
  const dir = direction === 'asc' ? 1 : -1;
  return arr.sort((a, b) => {
    const favDelta = (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0);
    if (favDelta !== 0) return favDelta;
    if (sortKey === 'name') return a.name.localeCompare(b.name) * dir;
    if (sortKey === 'downloads') return compareNumbers(a.downloads ?? null, b.downloads ?? null, direction);
    if (sortKey === 'runtime') {
      const ra = getRuntimeLabel(a);
      const rb = getRuntimeLabel(b);
      const kindDelta = RUNTIME_SORT_WEIGHT[ra.kind] - RUNTIME_SORT_WEIGHT[rb.kind];
      if (kindDelta !== 0) return kindDelta * dir;
      return ra.detail.localeCompare(rb.detail) * dir;
    }
    if (sortKey === 'setup') {
      const [sa, sb] = [getSetupRequirement(a), getSetupRequirement(b)];
      const unknownLast = Number(sa === 'unknown') - Number(sb === 'unknown');
      return unknownLast || (SETUP_SORT_WEIGHT[sa] - SETUP_SORT_WEIGHT[sb]) * dir;
    }
    if (sortKey === 'verified') return -compareTrust(a, b) * dir;
    // Default sort = release date (published preferred, fallback updated).
    const aV = a.publishedAt ?? a.updatedAt;
    const bV = b.publishedAt ?? b.updatedAt;
    return compareNumbers(dateValue(aV), dateValue(bV), direction);
  });
}
