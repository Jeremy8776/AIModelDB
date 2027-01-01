/** Pages of a list that is already filtered and sorted. Shared by all tabs. */
import { useCallback, useMemo, useState } from 'react';

/**
 * @param listKey Names the search, filters and order. When it changes, the user looks at
 *                another list, so the first page is shown.
 * @param pageSize Null shows all rows on one page.
 */
export function usePagedList<T>(items: T[], listKey: string, pageSize: number | null) {
    const [current, setCurrent] = useState({ listKey, page: 1 });
    const totalPages = pageSize ? Math.max(1, Math.ceil(items.length / pageSize)) : 1;
    // A delete can also leave fewer pages than the one that is open.
    const page = current.listKey === listKey ? Math.min(current.page, totalPages) : 1;

    const pageItems = useMemo(
        () => (pageSize ? items.slice((page - 1) * pageSize, page * pageSize) : items),
        [items, page, pageSize]
    );
    const setPage = useCallback((next: number) => setCurrent({ listKey, page: next }), [listKey]);

    return { page, setPage, totalPages, pageItems };
}
