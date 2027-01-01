/**
 * View state of the MCP or the Skills tab: sidebar filters, order, page, open record and
 * selection. The data itself comes from `useMCPServers` or `useSkills`. The Models tab keeps
 * its filters and its open model in useUIState, and shares the parts underneath.
 *
 * Invariant: `openRecord` is read from the live list, so the detail panel shows what is stored
 * now and closes when the record is deleted.
 */
import { useCallback, useMemo, useState } from 'react';
import type { EntityType } from '../types';
import type { Records } from '../utils/searchMatch';
import { useListSort, type MATCH, type SortChoice } from './useListSort';
import { useRecordList, type RecordListOptions } from './useRecordList';
import { useRecordSelection, type Feedback } from './useRecordSelection';

/** What a tab gets from the page around it. */
export interface ListContext extends Pick<RecordListOptions<EntityType, unknown, string>, 'query' | 'visible' | 'keep'> {
    feedback: Feedback;
}

interface ListStateOptions<K extends EntityType, F, S extends string>
    extends ListContext, Pick<RecordListOptions<K, F, S | typeof MATCH>, 'tab' | 'records' | 'applyFilters' | 'sortRecords'> {
    noFilters: F;
    sortKeys: readonly S[];
    initialSort: SortChoice<S>;
    remove: (records: Records[K][]) => void;
    putBack: (records: Records[K][]) => void;
    save: (records: Records[K][]) => void;
}

export function useListState<K extends EntityType, F extends object, S extends string>({
    tab, records, query, visible, keep, feedback, noFilters, applyFilters, sortKeys, initialSort, sortRecords, remove, putBack, save,
}: ListStateOptions<K, F, S>) {
    const [filters, setAllFilters] = useState(noFilters);
    const [openId, setOpenId] = useState<string | null>(null);
    const [pageSize, setPageSize] = useState<number | null>(100);
    const sort = useListSort(tab, sortKeys, initialSort, query);

    const setFilters = useCallback((changes: Partial<F>) => setAllFilters(current => ({ ...current, ...changes })), []);
    const clearFilters = useCallback(() => setAllFilters(noFilters), [noFilters]);

    const list = useRecordList({
        tab, records, query, filters, applyFilters, sortKey: sort.sortKey, sortDirection: sort.sortDirection, sortRecords, pageSize, visible, keep,
    });
    const selection = useRecordSelection({ tab, records, pageItems: list.pageItems, remove, putBack, save, ...feedback });

    const openRecord = useMemo(
        () => (openId === null ? null : records.find(record => record.id === openId) ?? null),
        [openId, records]
    );

    return {
        ...list,
        filters, setFilters, clearFilters,
        hasFilters: JSON.stringify(filters) !== JSON.stringify(noFilters),
        sort,
        pageSize, setPageSize,
        openRecord, setOpenId,
        /** A second click on the open row closes the panel. */
        toggleOpen: useCallback((record: Records[K]) => setOpenId(current => (current === record.id ? null : record.id)), []),
        selection,
    };
}
