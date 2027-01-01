/** The Models list: the shared list steps, and how many models were left out without a value. */
import { useMemo } from 'react';
import { Model } from '../types';
import { applySidebarFilters, countUnknownInSearch, sortModels, type SidebarFilters } from '../utils/filterLogic';
import { useRecordList, type RecordListOptions } from './useRecordList';
import { keepAll } from './useWhatIsNew';

type Options = Omit<RecordListOptions<'models', SidebarFilters, Parameters<typeof sortModels>[1]>, 'tab' | 'applyFilters' | 'sortRecords'>;

const applyFilters = (models: Model[], filters: SidebarFilters) => applySidebarFilters(models, filters).list;

export function useModelFiltering(options: Options) {
    const { records, query, filters, visible = true, keep = keepAll } = options;
    const list = useRecordList({ ...options, tab: 'models', applyFilters, sortRecords: sortModels });
    const { matched } = list;
    /** Left out only because they have no context, price or size to compare. */
    const unknownCount = useMemo(
        () => (visible ? applySidebarFilters(matched, filters).unknown + countUnknownInSearch(keep('models', records), query, filters) : 0),
        [visible, matched, filters, keep, records, query]
    );
    return { ...list, unknownCount };
}
