/**
 * The order of one tab's list.
 *
 * Invariants:
 *  - The user's choice is kept for each tab and survives a restart.
 *  - While the search has words, the best match comes first, until the user picks another
 *    order. That pick lasts until the search box is empty again.
 */
import { useCallback, useState } from 'react';
import type { EntityType } from '../types';
import type { SortDirection } from '../utils/compare';
import { compileSearch } from '../utils/searchMatch';

export interface SortChoice<K extends string> {
    key: K;
    direction: SortDirection;
}

export const MATCH = 'match';
const storageKey = (tab: EntityType) => `aiModelDB_sort_${tab}`;

function readSaved<K extends string>(tab: EntityType, allowed: readonly K[], initial: SortChoice<K>): SortChoice<K> {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey(tab)) ?? 'null') as SortChoice<K> | null;
        if (saved && allowed.includes(saved.key)) return { key: saved.key, direction: saved.direction === 'asc' ? 'asc' : 'desc' };
    } catch { /* no storage, or not ours: use the default */ }
    return initial;
}

export function useListSort<K extends string>(tab: EntityType, allowed: readonly K[], initial: SortChoice<K>, query: string) {
    const [saved, setSaved] = useState(() => readSaved(tab, allowed, initial));
    const [pickedInSearch, setPickedInSearch] = useState(false);
    const searching = compileSearch(tab, query).ranked;
    if (!searching && pickedInSearch) setPickedInSearch(false);

    const setSort = useCallback((key: K | typeof MATCH, direction: SortDirection) => {
        setPickedInSearch(key !== MATCH);
        if (key === MATCH) return;
        setSaved({ key, direction });
        try {
            localStorage.setItem(storageKey(tab), JSON.stringify({ key, direction }));
        } catch { /* the order still applies until the app closes */ }
    }, [tab]);

    const byMatch = searching && !pickedInSearch;
    return {
        sortKey: byMatch ? MATCH : saved.key as K | typeof MATCH,
        sortDirection: byMatch ? 'desc' as const : saved.direction,
        /** True while "Best match" is a possible order. */
        searching,
        setSort,
    };
}
