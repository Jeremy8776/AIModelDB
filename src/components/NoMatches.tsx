/** Shown when a search or a filter leaves nothing in the open tab, with the ways out of it. */
import { useTranslation } from 'react-i18next';
import { useEntityType } from '../context/EntityTypeContext';
import type { EntityType } from '../types';
import type { CrossEntityCounts } from '../utils/searchMatch';

export interface NoMatchesProps {
    message: string;
    /** More about the result, for example how many models have no value to compare. */
    note?: string;
    /** Given while the search box has text. */
    onClearSearch?: () => void;
    /** Given while a sidebar filter is on. */
    onClearFilters?: () => void;
    /** What the same search finds in each tab. Omit without a search. */
    matchCounts?: CrossEntityCounts;
}

export function NoMatches({ message, note, onClearSearch, onClearFilters, matchCounts }: NoMatchesProps) {
    const { t } = useTranslation();
    const { activeEntity, setActiveEntity } = useEntityType();
    const elsewhere: [EntityType, string][] = [
        ['models', t('noMatches.inModels', { defaultValue: '{{total}} in Models', total: matchCounts?.models.toLocaleString() })],
        ['mcp', t('noMatches.inMcp', { defaultValue: '{{total}} in MCP Servers', total: matchCounts?.mcp.toLocaleString() })],
        ['skills', t('noMatches.inSkills', { defaultValue: '{{total}} in Skills', total: matchCounts?.skills.toLocaleString() })],
    ];
    const button = 'rounded-lg border border-border bg-bg-card px-3 py-2 text-sm font-medium text-text hover:border-accent';

    return (
        <div className="flex min-h-[30vh] flex-col items-center justify-center gap-4 rounded-2xl rounded-ss-none border border-border bg-bg p-8 text-center">
            <p className="text-sm text-text-secondary">{message}</p>
            {note && <p className="text-xs text-text-secondary">{note}</p>}
            <div className="flex flex-wrap items-center justify-center gap-2">
                {onClearSearch && <button type="button" className={button} onClick={onClearSearch}>{t('header.clearSearch', { defaultValue: 'Clear search' })}</button>}
                {onClearFilters && <button type="button" className={button} onClick={onClearFilters}>{t('filters.clearFilters')}</button>}
                {matchCounts && elsewhere.filter(([entity]) => entity !== activeEntity && matchCounts[entity] > 0).map(([entity, label]) => (
                    <button key={entity} type="button" className={button} onClick={() => setActiveEntity(entity)}>{label}</button>
                ))}
            </div>
        </div>
    );
}
