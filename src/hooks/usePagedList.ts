/** Pages of a list that is already filtered and sorted. Shared by the MCP and Skills tabs. */
import { useMemo, useState } from 'react';

/**
 * @param listKey Names the search, filters and order. When it changes, the user looks at
 *                another list, so the first page is shown.
 */
export function usePagedList<T>(items: T[], listKey: string) {
    const [pageSize, setPageSize] = useState<number | null>(100);
    const [current, setCurrent] = useState({ listKey, page: 1 });
    const totalPages = pageSize ? Math.max(1, Math.ceil(items.length / pageSize)) : 1;
    // A delete can also leave fewer pages than the one that is open.
    const page = current.listKey === listKey ? Math.min(current.page, totalPages) : 1;

    const pageItems = useMemo(
        () => (pageSize ? items.slice((page - 1) * pageSize, page * pageSize) : items),
        [items, page, pageSize]
    );

    return { page, setPage: (next: number) => setCurrent({ listKey, page: next }), pageSize, setPageSize, totalPages, pageItems };
}
