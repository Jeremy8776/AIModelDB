/**
 * The Sort menu of the toolbar. It offers the orders people ask for by name. An order that
 * was picked from a column title and is not in the menu shows as that column with an arrow.
 */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { EntityType } from '../../types';
import type { SortDirection } from '../../utils/compare';
import { ThemedSelect } from '../ThemedSelect';

export interface SortMenuProps {
    entity: EntityType;
    sortKey: string;
    sortDirection: SortDirection;
    /** True while the search has words, so "Best match" means something. */
    searching: boolean;
    onSort: (key: string, direction: SortDirection) => void;
}

type Choice = [value: string, label: string];

function choicesFor(entity: EntityType, t: TFunction): Choice[] {
    const newest = t('sort.newest', { defaultValue: 'Newest' });
    const name = t('sort.name', { defaultValue: 'Name A to Z' });
    const downloads: Choice = ['downloads:desc', t('sort.downloads', { defaultValue: 'Most downloaded' })];
    if (entity === 'mcp') return [['updatedAt:desc', newest], downloads, ['name:asc', name]];
    if (entity === 'skills') return [['release_date:desc', newest], ['name:asc', name]];
    return [
        ['release_date:desc', newest],
        ['recent:desc', t('sort.updated', { defaultValue: 'Recently updated' })],
        downloads,
        ['pricing:asc', t('sort.cheapest', { defaultValue: 'Cheapest' })],
        ['context:desc', t('sort.context', { defaultValue: 'Largest context' })],
        ['parameters:asc', t('sort.smallest', { defaultValue: 'Smallest size' })],
        ['name:asc', name],
        ['provider:asc', t('sort.provider', { defaultValue: 'Provider A to Z' })],
    ];
}

/** The titles of the columns that can sort a list, as the tables show them. */
function columnLabel(key: string, t: TFunction): string {
    const labels: Record<string, string> = {
        name: t('table.name'),
        release_date: t('table.releaseDate'),
        updatedAt: t('table.releaseDate'),
        domain: t('table.domain'),
        pricing: t('modelDetail.pricing'),
        license: t('table.license'),
        runtime: t('mcpTable.runtime', { defaultValue: 'How to run' }),
        setup: t('mcpTable.setup', { defaultValue: 'Setup' }),
        verified: t('mcpTable.verified', { defaultValue: 'Provenance' }),
        type: t('skillsTable.type', { defaultValue: 'Type' }),
        family: t('skillsTable.family', { defaultValue: 'Category' }),
        origin: t('skillsTable.origin', { defaultValue: 'Origin' }),
    };
    return labels[key] ?? key;
}

export function SortMenu({ entity, sortKey, sortDirection, searching, onSort }: SortMenuProps) {
    const { t } = useTranslation();
    const current = `${sortKey}:${sortDirection}`;
    const choices = choicesFor(entity, t);
    if (searching) choices.unshift(['match:desc', t('sort.match', { defaultValue: 'Best match' })]);
    if (!choices.some(([value]) => value === current)) {
        choices.push([current, `${columnLabel(sortKey, t)} ${sortDirection === 'asc' ? '↑' : '↓'}`]);
    }
    const label = t('sort.label', { defaultValue: 'Sort by' });

    return (
        <div className="flex items-center gap-2">
            <span className="text-xs text-text" aria-hidden="true">{label}</span>
            <div className="min-w-[10rem]">
                <ThemedSelect
                    ariaLabel={label}
                    value={current}
                    onChange={value => {
                        const [key, direction] = value.split(':');
                        onSort(key, direction as SortDirection);
                    }}
                    options={choices.map(([value, text]) => ({ value, label: text }))}
                />
            </div>
        </div>
    );
}
