/**
 * Opens the agent review pop-up when a new agent edit or flag arrives.
 *
 * Invariants:
 * - Only arrivals open it. Changes already stored when the app starts (the
 *   store's first load) do not, so a restart does not pop up on its own. A
 *   change that arrives while the store is still loading, or before this hook
 *   subscribed, is an arrival: the baseline is the stored ids, not timing.
 * - Each change opens it at most once: closing the pop-up with items left
 *   keeps it closed until another new change arrives.
 */
import { useEffect, useRef } from 'react';
import { getReviewState, getStoredPendingIds, subscribeReview } from '../services/mcp/agentReviewStore';

/** Ids in `next` that are not in `seen`. */
export function newPendingIds(seen: ReadonlySet<string>, next: readonly { id: string }[]): string[] {
    return next.filter(change => !seen.has(change.id)).map(change => change.id);
}

export function useAgentReviewPopup(open: () => void) {
    const openRef = useRef(open);
    openRef.current = open;

    useEffect(() => {
        const seen = new Set<string>();
        const check = () => {
            const state = getReviewState();
            if (!state.loaded) return; // the baseline is known only once storage is read
            const fresh = newPendingIds(seen, state.pending);
            fresh.forEach(id => seen.add(id));
            const stored = getStoredPendingIds();
            if (fresh.some(id => !stored.has(id))) openRef.current();
        };
        check();
        return subscribeReview(check);
    }, []);
}
