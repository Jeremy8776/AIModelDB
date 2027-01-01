/** Sortable header row for the MCP servers table. Same grid as the Models header. */
import { useTranslation } from 'react-i18next';
import type { SortDirection } from '../../utils/compare';
import { ENTITY_GRID } from '../table/entityGrid';
import { SortButton } from '../table/SortButton';

export const MCP_SORT_KEYS = ['name', 'updatedAt', 'downloads', 'runtime', 'setup', 'verified'] as const;
export type MCPSortKey = typeof MCP_SORT_KEYS[number];

export interface MCPTableHeaderProps {
    sortKey: MCPSortKey | 'match';
    sortDirection: SortDirection;
    onSortChange: (key: MCPSortKey, direction: SortDirection) => void;
    theme: 'light' | 'dark';
}

export function MCPTableHeader({ sortKey, sortDirection, onSortChange, theme }: MCPTableHeaderProps) {
    const { t } = useTranslation();
    const textSubtle = theme === 'dark' ? 'text-zinc-400' : 'text-gray-800';
    const column = (key: MCPSortKey, label: string, first: SortDirection, hint?: string) => (
        <SortButton label={label} hint={hint} first={first} active={sortKey === key ? sortDirection : null} onSort={direction => onSortChange(key, direction)} />
    );

    return (
        <div className={`${ENTITY_GRID} px-5 py-2 text-xs ${textSubtle} border-b`}>
            <div aria-hidden="true" />
            {column('name', t('mcpTable.name', { defaultValue: 'Name' }), 'asc')}
            {column('updatedAt', t('mcpTable.releaseDate', { defaultValue: 'Release Date' }), 'desc')}
            {column('runtime', t('mcpTable.runtime', { defaultValue: 'How to run' }), 'asc',
                t('mcpTable.runtimeHint', { defaultValue: 'Local install (node, python, docker, …) or remote endpoint (HTTP, SSE, WebSocket).' }))}
            {column('setup', t('mcpTable.setup', { defaultValue: 'Setup' }), 'asc',
                t('mcpTable.setupHint', { defaultValue: 'What you have to supply before it runs: API keys, env vars or headers. None means nothing extra needed.' }))}
            {column('verified', t('mcpTable.verified', { defaultValue: 'Provenance' }), 'desc',
                t('mcpTable.verifiedHint', { defaultValue: 'Order: official or Docker signed first, then installable, listed by more sources, updated recently, more installs. Not a security audit.' }))}
        </div>
    );
}
