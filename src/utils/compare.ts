/**
 * Comparator helpers for table sorting.
 *
 * Invariant: a missing value sorts last in both directions, and two missing
 * values are equal. A comparator that breaks the second rule gives a different
 * order on every sort.
 */
export type SortDirection = 'asc' | 'desc';

export function compareNumbers(a: number | null, b: number | null, direction: SortDirection): number {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    return direction === 'asc' ? a - b : b - a;
}

/** Epoch ms of a date string, or null when it is missing or not a date. */
export function dateValue(date?: string | null): number | null {
    const time = date ? Date.parse(date) : NaN;
    return Number.isNaN(time) ? null : time;
}
