/** The MCP servers table: its columns. The sort order is in utils/mcpListLogic. */
import { useTranslation } from 'react-i18next';
import { MCPServer } from '../../types';
import type { MCPSortKey } from '../../utils/mcpListLogic';
import { EntityTable, type TableProps } from '../table/EntityTable';
import { MCPRow } from './MCPRow';

export function MCPTable(table: TableProps<MCPServer, MCPSortKey>) {
    const { t } = useTranslation();
    return (
        <EntityTable
            {...table}
            label={t('entityTabs.mcp', { defaultValue: 'MCP Servers' })}
            columns={[
                { key: 'name', label: t('mcpTable.name', { defaultValue: 'Name' }), first: 'asc' },
                { key: 'updatedAt', label: t('mcpTable.releaseDate', { defaultValue: 'Release Date' }), first: 'desc' },
                {
                    key: 'runtime', label: t('mcpTable.runtime', { defaultValue: 'How to run' }), first: 'asc',
                    hint: t('mcpTable.runtimeHint', { defaultValue: 'Local install (node, python, docker, …) or remote endpoint (HTTP, SSE, WebSocket).' }),
                },
                {
                    key: 'setup', label: t('mcpTable.setup', { defaultValue: 'Setup' }), first: 'asc',
                    hint: t('mcpTable.setupHint', { defaultValue: 'What you have to supply before it runs: API keys, env vars or headers. None means nothing extra needed.' }),
                },
                {
                    key: 'verified', label: t('mcpTable.verified', { defaultValue: 'Provenance' }), first: 'desc',
                    hint: t('mcpTable.verifiedHint', { defaultValue: 'Order: official or Docker signed first, then installable, listed by more sources, updated recently, more installs. Not a security audit.' }),
                },
            ]}
            renderRow={(server, state) => <MCPRow server={server} {...state} />}
        />
    );
}
