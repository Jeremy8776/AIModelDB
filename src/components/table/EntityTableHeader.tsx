/** The title row of a table: a box that selects the page, then one sort button for each column. */
import { useTranslation } from 'react-i18next';
import type { SortDirection } from '../../utils/compare';
import { RoundCheckbox } from '../RoundCheckbox';
import { ENTITY_GRID } from './entityGrid';
import { SortButton } from './SortButton';

export interface EntityColumn<S extends string> {
    key: S;
    label: string;
    hint?: string;
    /** What the first click does: A to Z for text, newest first for a date, cheapest first for a price. */
    first: SortDirection;
}

export interface TableSort<S extends string> {
    /** 'match' while the best search result comes first: then no column is marked. */
    sortKey: S | 'match';
    sortDirection: SortDirection;
    setSort: (key: S, direction: SortDirection) => void;
}

interface EntityTableHeaderProps<S extends string> {
    columns: EntityColumn<S>[];
    sort: TableSort<S>;
    isPageSelected: boolean;
    onSelectPage: (selected: boolean) => void;
    theme: 'light' | 'dark';
}

export function EntityTableHeader<S extends string>({ columns, sort, isPageSelected, onSelectPage, theme }: EntityTableHeaderProps<S>) {
    const { t } = useTranslation();
    const { sortKey, sortDirection, setSort } = sort;

    return (
        <div role="row" aria-rowindex={1} className={`${ENTITY_GRID} px-5 py-2 text-xs ${theme === 'dark' ? 'text-zinc-400' : 'text-gray-800'} border-b`}>
            {/* At the start of its column, so it stands under the first tab at every width. */}
            <div role="columnheader" className="flex justify-start ps-6">
                <RoundCheckbox
                    checked={isPageSelected}
                    onChange={onSelectPage}
                    size="sm"
                    ariaLabel={t('table.selectPage', { defaultValue: 'Select all rows on this page' })}
                />
            </div>
            {columns.map(({ key, label, hint, first }) => {
                const active = sortKey === key ? sortDirection : null;
                return (
                    <div key={key} role="columnheader" aria-sort={active === null ? undefined : active === 'asc' ? 'ascending' : 'descending'} className="min-w-0">
                        <SortButton label={label} hint={hint} first={first} active={active} onSort={direction => setSort(key, direction)} />
                    </div>
                );
            })}
        </div>
    );
}
