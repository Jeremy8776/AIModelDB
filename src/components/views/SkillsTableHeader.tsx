import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ENTITY_GRID } from '../table/entityGrid';

export type SkillSortKey = 'name' | 'release_date' | 'type' | 'family' | 'origin';

export interface SkillsTableHeaderProps {
    sortKey: SkillSortKey;
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: SkillSortKey, direction: 'asc' | 'desc') => void;
    theme: 'light' | 'dark';
}

/**
 * Sortable header for the Skills table. Mirrors ModelTable/MCPTable header
 * (shared grid, checkbox column, identical sort-button visuals).
 */
export function SkillsTableHeader({
    sortKey,
    sortDirection,
    onSortChange,
    theme,
}: SkillsTableHeaderProps) {
    const { t } = useTranslation();
    const textSubtle = theme === 'dark' ? 'text-zinc-400' : 'text-gray-800';

    const handleSortClick = (key: SkillSortKey) => {
        if (sortKey === key) onSortChange(key, sortDirection === 'asc' ? 'desc' : 'asc');
        else onSortChange(key, 'desc');
    };

    const renderSortButton = (key: SkillSortKey, label: string) => {
        const isActive = sortKey === key;
        return (
            <button
                onClick={() => handleSortClick(key)}
                className="flex min-w-0 items-center gap-1 transition-colors cursor-pointer"
                style={{ color: isActive ? 'var(--accent)' : undefined }}
                onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.color = 'var(--accent)'; }}
                onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = ''; }}
            >
                <span className="truncate">{label}</span>
                {isActive ? (
                    sortDirection === 'asc' ? <ArrowUp className="h-3 w-3 shrink-0" /> : <ArrowDown className="h-3 w-3 shrink-0" />
                ) : (
                    <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" />
                )}
            </button>
        );
    };

    return (
        <div className={`${ENTITY_GRID} px-5 py-2 text-xs ${textSubtle} border-b`}>
            <div aria-hidden="true" />
            {renderSortButton('name', t('skillsTable.name', { defaultValue: 'Name' }))}
            {renderSortButton('release_date', t('skillsTable.releaseDate', { defaultValue: 'Release Date' }))}
            {renderSortButton('type', t('skillsTable.type', { defaultValue: 'Type' }))}
            {renderSortButton('family', t('skillsTable.family', { defaultValue: 'Category' }))}
            {renderSortButton('origin', t('skillsTable.origin', { defaultValue: 'Origin' }))}
        </div>
    );
}
