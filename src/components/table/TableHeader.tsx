/** Sortable header row for the Models table. */
import { useTranslation } from 'react-i18next';
import type { SortDirection } from '../../utils/compare';
import type { ModelSortKey } from '../../utils/filterLogic';
import { RoundCheckbox } from '../RoundCheckbox';
import { ENTITY_GRID } from './entityGrid';
import { SortButton } from './SortButton';

export interface TableHeaderProps {
    /** 'match' while the best search result comes first: then no column is marked. */
    sortKey: ModelSortKey | 'match';
    sortDirection: SortDirection;
    onSortChange: (key: ModelSortKey, direction: SortDirection) => void;
    theme: 'light' | 'dark';
    isAllSelected?: boolean;
    onSelectAll?: (selected: boolean) => void;
}

export function TableHeader({ sortKey, sortDirection, onSortChange, theme, isAllSelected, onSelectAll }: TableHeaderProps) {
    const { t } = useTranslation();
    const textSubtle = theme === 'dark' ? 'text-zinc-400' : 'text-gray-800';
    const column = (key: ModelSortKey, label: string, first: SortDirection) => (
        <SortButton label={label} first={first} active={sortKey === key ? sortDirection : null} onSort={direction => onSortChange(key, direction)} />
    );

    return (
        <div className={`${ENTITY_GRID} px-5 py-2 text-xs ${textSubtle} border-b`}>
            {/* Checkbox Column: left-anchored (pl-6) so it sits at a stable x under
                the leftmost entity tab, instead of drifting with the fluid column width. */}
            <div className="flex justify-start ps-6">
                <RoundCheckbox
                    checked={!!isAllSelected}
                    onChange={(checked) => onSelectAll && onSelectAll(checked)}
                    size="sm"
                    ariaLabel={t('common.select')}
                />
            </div>
            {column('name', t('table.name'), 'asc')}
            {column('release_date', t('table.releaseDate'), 'desc')}
            {column('domain', t('table.domain'), 'asc')}
            {column('pricing', t('modelDetail.pricing'), 'asc')}
            {column('license', t('table.license'), 'asc')}
        </div>
    );
}
