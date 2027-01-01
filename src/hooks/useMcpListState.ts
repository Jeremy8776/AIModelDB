/**
 * View state for the MCP servers tab: sidebar filters, sort, pagination
 * and the open server. The data itself comes from `useMCPServers`.
 *
 * Invariants:
 *  - A page size of null means "show all" (same as the Models tab).
 *  - Another search, filter or order starts at page 1 again.
 *  - While another tab is open the list is not put in order, because nobody sees it.
 *  - `currentMcpSelected` is re-read from `servers` on every change, so the
 *    detail panel shows live data and closes when the server is deleted.
 */
import { useCallback, useMemo, useState } from 'react';
import { MCPServer } from '../types';
import { MCP_SORT_KEYS } from '../components/views/MCPTableHeader';
import { transportsOf } from '../utils/mcpDisplay';
import { applyMcpFilters, sortMcpServers, type McpFilters } from '../utils/mcpListLogic';
import { isDeprecated } from '../utils/mcpStatus';
import { searchRecords } from '../utils/searchMatch';
import { useListSort } from './useListSort';
import { usePagedList } from './usePagedList';
import { keepAll, type KeepNew } from './useWhatIsNew';

export type McpListState = ReturnType<typeof useMcpListState>;

const NO_FILTERS: McpFilters = {
  transport: 'all', registry: 'all', verified: 'all', favoritesOnly: false, installableOnly: false, showDeprecated: false, hasPackagesOnly: false, hasRemotesOnly: false,
};

export function useMcpListState(servers: MCPServer[], query: string, visible = true, keep: KeepNew = keepAll) {
  const [mcpFilters, setAllFilters] = useState(NO_FILTERS);
  const [mcpSelected, setMcpSelected] = useState<MCPServer | null>(null);
  const mcpSort = useListSort('mcp', MCP_SORT_KEYS, { key: 'verified', direction: 'desc' }, query);
  const { sortKey, sortDirection } = mcpSort;

  const setMcpFilters = useCallback((changes: Partial<McpFilters>) => setAllFilters(current => ({ ...current, ...changes })), []);
  const clearMcpFilters = useCallback(() => setAllFilters(NO_FILTERS), []);

  /** A transport that no server has is not offered as a filter. */
  const mcpTransports = useMemo(() => new Set(servers.flatMap(transportsOf)), [servers]);

  const mcpMatched = useMemo(() => searchRecords('mcp', keep('mcp', servers), query), [servers, query, keep]);
  /** How many of them are deprecated, for the switch that shows them. */
  const deprecatedCount = useMemo(() => mcpMatched.filter(server => !server.isFavorite && isDeprecated(server)).length, [mcpMatched]);
  const mcpFiltered = useMemo(() => applyMcpFilters(mcpMatched, mcpFilters), [mcpMatched, mcpFilters]);
  const mcpSorted = useMemo(
    () => (visible ? sortMcpServers(mcpFiltered, sortKey, sortDirection, query) : mcpFiltered),
    [visible, mcpFiltered, sortKey, sortDirection, query]
  );
  const paged = usePagedList(mcpSorted, `${query}|${sortKey}|${sortDirection}|${JSON.stringify(mcpFilters)}`);

  const currentMcpSelected = useMemo(
    () => mcpSelected ? servers.find(server => server.id === mcpSelected.id) || null : null,
    [mcpSelected, servers]
  );

  return {
    mcpTransports, deprecatedCount,
    mcpFilters, setMcpFilters, clearMcpFilters,
    hasMcpFilters: JSON.stringify(mcpFilters) !== JSON.stringify(NO_FILTERS),
    mcpSelected, setMcpSelected,
    currentMcpSelected,
    mcpSort,
    /** Every server that the search finds, before the sidebar filters. */
    mcpMatched,
    mcpPage: paged.page, setMcpPage: paged.setPage,
    mcpPageSize: paged.pageSize, setMcpPageSize: paged.setPageSize,
    mcpTotalPages: paged.totalPages,
    mcpPageItems: paged.pageItems,
  };
}
