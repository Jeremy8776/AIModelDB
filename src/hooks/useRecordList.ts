/**
 * From all records of one tab to the rows of the open page: search, sidebar filters, order
 * and page, in that order. Every tab uses it, so they cannot drift apart.
 *
 * Invariants:
 *  - The search runs once per query. `matched` also gives the tab count and the suggestions.
 *  - While another tab is open the list is not put in order, because nobody sees it.
 *  - Another search, filter or order starts at page 1 again.
 *  - `applyFilters` and `sortRecords` are module functions, and `filters` only changes when a
 *    filter does. Otherwise the lists are worked out again on every render.
 */
import { useMemo } from 'react';
import type { EntityType } from '../types';
import type { SortDirection } from '../utils/compare';
import { searchRecords, type Records } from '../utils/searchMatch';
import { usePagedList } from './usePagedList';
import { keepAll, type KeepNew } from './useWhatIsNew';

export interface RecordListOptions<K extends EntityType, F, S extends string> {
    tab: K;
    records: Records[K][];
    query: string;
    filters: F;
    applyFilters: (records: Records[K][], filters: F) => Records[K][];
    sortKey: S;
    sortDirection: SortDirection;
    sortRecords: (records: Records[K][], key: S, direction: SortDirection, query: string) => Records[K][];
    /** Null shows all rows. */
    pageSize: number | null;
    visible?: boolean;
    keep?: KeepNew;
}

export function useRecordList<K extends EntityType, F, S extends string>({
    tab, records, query, filters, applyFilters, sortKey, sortDirection, sortRecords, pageSize, visible = true, keep = keepAll,
}: RecordListOptions<K, F, S>) {
    const matched = useMemo(() => searchRecords(tab, keep(tab, records), query), [tab, records, query, keep]);
    const left = useMemo(() => applyFilters(matched, filters), [applyFilters, matched, filters]);
    const filtered = useMemo(
        () => (visible ? sortRecords(left, sortKey, sortDirection, query) : left),
        [visible, sortRecords, left, sortKey, sortDirection, query]
    );
    const pages = usePagedList(filtered, JSON.stringify([query, sortKey, sortDirection, filters]), pageSize);

    return {
        /** Every record that the search finds, before the sidebar filters. */
        matched,
        filtered,
        ...pages,
    };
}
