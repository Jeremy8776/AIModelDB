/**
 * The Models list: search, sidebar filters, order and page, in that order.
 *
 * Invariants:
 *  - The search runs once per query. `matched` also gives the tab count and the suggestions.
 *  - While another tab is open the list is not put in order, because nobody sees it.
 */
import { useState, useEffect, useMemo } from 'react';
import { Model } from '../types';
import { applySidebarFilters, countUnknownInSearch, FilterOptions, sortModels } from '../utils/filterLogic';
import { searchRecords } from '../utils/searchMatch';
import { keepAll, type KeepNew } from './useWhatIsNew';

export type { FilterOptions };

export function useModelFiltering(allModels: Model[], options: FilterOptions, visible = true, keep: KeepNew = keepAll) {
  const models = useMemo(() => keep('models', allModels), [keep, allModels]);
  const { query, sortKey, sortDirection = 'asc', pageSize } = options;
  const [page, setPage] = useState(1);
  // `options` is rebuilt on every render. Its content is what counts, so it is compared as text.
  const filterKey = JSON.stringify({ ...options, query: '', sortKey: '', sortDirection: '', pageSize: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => options, [filterKey]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [query, sortKey, sortDirection, filterKey]);

  const matched = useMemo(() => searchRecords('models', models, query), [models, query]);
  const { list, unknown } = useMemo(() => applySidebarFilters(matched, filters), [matched, filters]);
  const unknownInSearch = useMemo(() => (visible ? countUnknownInSearch(models, query, filters) : 0), [visible, models, query, filters]);
  const filtered = useMemo(
    () => (visible ? sortModels(list, sortKey, sortDirection, query) : list),
    [visible, list, sortKey, sortDirection, query]
  );

  const total = filtered.length;
  const perPage = pageSize ?? total;
  const totalPages = perPage ? Math.max(1, Math.ceil(total / perPage)) : 1;
  const pageSafe = Math.min(page, totalPages);
  const start = perPage ? (pageSafe - 1) * perPage : 0;
  const pageItems = useMemo(() => filtered.slice(start, perPage ? start + perPage : undefined), [filtered, start, perPage]);

  return {
    matched,
    filtered,
    /** Left out only because they have no context, price or size to compare. */
    unknownCount: unknown + unknownInSearch,
    total,
    page,
    setPage,
    totalPages,
    pageItems,
    pageSafe
  };
}
