/**
 * View state for the MCP servers tab: sidebar filters, sort, pagination
 * and the open server. The data itself comes from `useMCPServers`.
 *
 * Invariants:
 *  - A page size of null means "show all" (same as the Models tab).
 *  - The page snaps back to 1 when filters shrink the list below it.
 *  - `currentMcpSelected` is re-read from `servers` on every change, so the
 *    detail panel shows live data and closes when the server is deleted.
 */
import { useEffect, useMemo, useState } from 'react';
import { MCPServer } from '../types';
import { MCPTransportFilter, MCPRegistryFilter, MCPVerifiedFilter } from '../components/views/MCPFiltersSidebar';
import { MCPSortKey } from '../components/views/MCPTableHeader';
import { transportsOf } from '../utils/mcpDisplay';
import { filterMcpServers, sortMcpServers } from '../utils/mcpListLogic';

export type McpListState = ReturnType<typeof useMcpListState>;

export function useMcpListState(servers: MCPServer[], query: string) {
  const [mcpTransport, setMcpTransport] = useState<MCPTransportFilter>('all');
  const [mcpRegistry, setMcpRegistry] = useState<MCPRegistryFilter>('all');
  const [mcpVerified, setMcpVerified] = useState<MCPVerifiedFilter>('all');
  const [mcpFavoritesOnly, setMcpFavoritesOnly] = useState(false);
  const [mcpHasPackagesOnly, setMcpHasPackagesOnly] = useState(false);
  const [mcpHasRemotesOnly, setMcpHasRemotesOnly] = useState(false);
  const [mcpSelected, setMcpSelected] = useState<MCPServer | null>(null);
  const [mcpSortKey, setMcpSortKey] = useState<MCPSortKey>('updatedAt');
  const [mcpSortDirection, setMcpSortDirection] = useState<'asc' | 'desc'>('desc');
  const [mcpPage, setMcpPage] = useState(1);
  const [mcpPageSize, setMcpPageSize] = useState<number | null>(100);

  /** A transport that no server has is not offered as a filter. */
  const mcpTransports = useMemo(() => new Set(servers.flatMap(transportsOf)), [servers]);

  const mcpFiltered = useMemo(() => filterMcpServers(servers, {
    transport: mcpTransport,
    registry: mcpRegistry,
    verified: mcpVerified,
    favoritesOnly: mcpFavoritesOnly,
    hasPackagesOnly: mcpHasPackagesOnly,
    hasRemotesOnly: mcpHasRemotesOnly,
  }, query), [servers, mcpTransport, mcpRegistry, mcpVerified, mcpFavoritesOnly, mcpHasPackagesOnly, mcpHasRemotesOnly, query]);

  const mcpSorted = useMemo(
    () => sortMcpServers(mcpFiltered, mcpSortKey, mcpSortDirection),
    [mcpFiltered, mcpSortKey, mcpSortDirection]
  );

  const mcpTotalPages = mcpPageSize ? Math.max(1, Math.ceil(mcpSorted.length / mcpPageSize)) : 1;
  const mcpPageItems = useMemo(() => {
    if (!mcpPageSize) return mcpSorted;
    const start = (mcpPage - 1) * mcpPageSize;
    return mcpSorted.slice(start, start + mcpPageSize);
  }, [mcpSorted, mcpPage, mcpPageSize]);

  // Snap back to page 1 if filters shrink the list below the current page.
  useEffect(() => {
    if (mcpPage > mcpTotalPages) setMcpPage(1);
  }, [mcpPage, mcpTotalPages]);

  const currentMcpSelected = useMemo(
    () => mcpSelected ? servers.find(server => server.id === mcpSelected.id) || null : null,
    [mcpSelected, servers]
  );

  return {
    mcpTransports,
    mcpTransport, setMcpTransport,
    mcpRegistry, setMcpRegistry,
    mcpVerified, setMcpVerified,
    mcpFavoritesOnly, setMcpFavoritesOnly,
    mcpHasPackagesOnly, setMcpHasPackagesOnly,
    mcpHasRemotesOnly, setMcpHasRemotesOnly,
    mcpSelected, setMcpSelected,
    currentMcpSelected,
    mcpSortKey, setMcpSortKey,
    mcpSortDirection, setMcpSortDirection,
    mcpPage, setMcpPage,
    mcpPageSize, setMcpPageSize,
    mcpTotalPages,
    mcpPageItems,
  };
}
