import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ENTITY_GRID } from '../table/entityGrid';

export type MCPSortKey = 'name' | 'updatedAt' | 'runtime' | 'setup' | 'verified';

export interface MCPTableHeaderProps {
    sortKey: MCPSortKey;
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: MCPSortKey, direction: 'asc' | 'desc') => void;
    theme: 'light' | 'dark';
}

/**
 * Sortable header row for the MCP servers table. Mirrors the Models
 * TableHeader exactly — same grid, same checkbox column, same
 * sort button visuals — with MCP-relevant column names.
 */
export function MCPTableHeader({
    sortKey,
    sortDirection,
    onSortChange,
    theme,
}: MCPTableHeaderProps) {
    const { t } = useTranslation();
    const textSubtle = theme === 'dark' ? 'text-zinc-400' : 'text-gray-800';

    const handleSortClick = (key: MCPSortKey) => {
        if (sortKey === key) {
            onSortChange(key, sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            onSortChange(key, 'desc');
        }
    };

    const renderSortButton = (key: MCPSortKey, label: string, hint?: string) => {
        const isActive = sortKey === key;
        return (
            <button
                onClick={() => handleSortClick(key)}
                className="flex min-w-0 items-center gap-1 transition-colors cursor-pointer"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.color = 'var(--accent)'; }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = ''; }}
                title={hint}
            >
                <span className="truncate">{label}</span>
                {isActive ? (
                    sortDirection === 'asc'
                        ? <ArrowUp className="h-3 w-3 shrink-0" />
                        : <ArrowDown className="h-3 w-3 shrink-0" />
                ) : (
                    <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" />
                )}
            </button>
        );
    };

    return (
        <div className={`${ENTITY_GRID} px-5 py-2 text-xs ${textSubtle} border-b`}>
            <div aria-hidden="true" />

            {renderSortButton('name', t('mcpTable.name', { defaultValue: 'Name' }))}
            {renderSortButton('updatedAt', t('mcpTable.releaseDate', { defaultValue: 'Release Date' }))}
            {renderSortButton(
                'runtime',
                t('mcpTable.runtime', { defaultValue: 'How to run' }),
                t('mcpTable.runtimeHint', { defaultValue: 'Local install (node, python, docker, …) or remote endpoint (HTTP, SSE, WebSocket).' })
            )}
            {renderSortButton(
                'setup',
                t('mcpTable.setup', { defaultValue: 'Setup' }),
                t('mcpTable.setupHint', { defaultValue: 'What you have to supply before it runs — API keys, env vars, or headers. None means nothing extra needed.' })
            )}
            {renderSortButton('verified', t('mcpTable.verified', { defaultValue: 'Provenance' }))}
        </div>
    );
}
