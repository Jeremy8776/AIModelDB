/** View state of the MCP servers tab (see useListState), with what its sidebar offers. */
import { useMemo } from 'react';
import { exportRecords } from '../services/exportService';
import type { MCPServer } from '../types';
import { transportsOf } from '../utils/mcpDisplay';
import { applyMcpFilters, MCP_SORT_KEYS, sortMcpServers, type McpFilters } from '../utils/mcpListLogic';
import { isDeprecated } from '../utils/mcpStatus';
import { useListState, type ListContext } from './useListState';
import type { useMCPServers } from './useMCPServers';

export type McpListState = ReturnType<typeof useMcpListState>;

const NO_FILTERS: McpFilters = {
    transport: 'all', registry: 'all', verified: 'all', favoritesOnly: false, installableOnly: false, showDeprecated: false, hasPackagesOnly: false, hasRemotesOnly: false,
};
const INITIAL_SORT = { key: 'verified', direction: 'desc' } as const;
const save = (mcpServers: MCPServer[]) => exportRecords({ mcpServers });

type Store = Pick<ReturnType<typeof useMCPServers>, 'servers' | 'deleteServers' | 'restoreServers'>;

export function useMcpListState({ servers, deleteServers, restoreServers }: Store, context: ListContext) {
    const list = useListState({
        ...context,
        tab: 'mcp', records: servers,
        noFilters: NO_FILTERS, applyFilters: applyMcpFilters,
        sortKeys: MCP_SORT_KEYS, initialSort: INITIAL_SORT, sortRecords: sortMcpServers,
        remove: deleteServers, putBack: restoreServers, save,
    });
    const { matched } = list;

    /** A transport that no server has is not offered as a filter. */
    const transports = useMemo(() => new Set(servers.flatMap(transportsOf)), [servers]);
    /** How many of the found servers are deprecated, for the switch that shows them. */
    const deprecatedCount = useMemo(() => matched.filter(server => !server.isFavorite && isDeprecated(server)).length, [matched]);

    return { ...list, transports, deprecatedCount };
}
