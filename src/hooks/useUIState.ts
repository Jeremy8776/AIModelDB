/**
 * State of the Models tab that is not data: the search text, the sidebar filters, the page
 * size and the open model. The search text is shared by all tabs. The order of the list is
 * kept by useListSort.
 */
import { useCallback, useState } from 'react';
import type { Model } from '../types';
import type { SidebarFilters } from '../utils/filterLogic';

export const NO_FILTERS: Required<SidebarFilters> = {
    domainPick: 'All',
    minDownloads: 0,
    licenseTypes: [],
    commercialAllowed: null,
    includeTags: [],
    excludeTags: [],
    favoritesOnly: false,
    hideNSFW: false,
    openWeightsOnly: false,
    toolsOnly: false,
    minContext: null,
    maxPrice: null,
    maxParameters: null,
    fitsMemoryGb: null,
};

export interface UIState {
    query: string;
    setQuery: (query: string) => void;

    filters: Required<SidebarFilters>;
    /** Changes the given filters and keeps the others. */
    setFilters: (changes: Partial<SidebarFilters>) => void;
    clearFilters: () => void;

    /** Null shows all rows. */
    pageSize: number | null;
    setPageSize: (size: number | null) => void;

    // Detail panel
    open: Model | null;
    setOpen: (model: Model | null) => void;
    /** A second click on the open row closes the panel. */
    toggleOpen: (model: Model) => void;
}

export const hasActiveFilters = (filters: SidebarFilters): boolean => JSON.stringify({ ...NO_FILTERS, ...filters }) !== JSON.stringify(NO_FILTERS);

export function useUIState(): UIState {
    const [query, setQuery] = useState('');
    const [filters, setAllFilters] = useState(NO_FILTERS);
    const [pageSize, setPageSize] = useState<number | null>(50);
    const [open, setOpen] = useState<Model | null>(null);

    const setFilters = useCallback((changes: Partial<SidebarFilters>) => setAllFilters(current => ({ ...current, ...changes })), []);
    const clearFilters = useCallback(() => setAllFilters(NO_FILTERS), []);

    const toggleOpen = useCallback((model: Model) => setOpen(current => (current?.id === model.id ? null : model)), []);

    return {
        query, setQuery,
        filters, setFilters, clearFilters,
        pageSize, setPageSize,
        open, setOpen, toggleOpen,
    };
}
