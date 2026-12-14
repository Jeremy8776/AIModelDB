/**
 * Opens the agent review pop-up when a new agent edit or flag arrives.
 *
 * Invariants:
 * - Only arrivals open it. Changes already stored when the app starts (the
 *   store's first load) do not, so a restart does not pop up on its own.
 * - Each change opens it at most once: closing the pop-up with items left
 *   keeps it closed until another new change arrives.
 */
import { useEffect, useRef } from 'react';
import { getReviewState, subscribeReview } from '../services/mcp/agentReviewStore';

/** Ids in `next` that are not in `seen`. */
export function newPendingIds(seen: ReadonlySet<string>, next: readonly { id: string }[]): string[] {
    return next.filter(change => !seen.has(change.id)).map(change => change.id);
}

export function useAgentReviewPopup(open: () => void) {
    const openRef = useRef(open);
    openRef.current = open;

    useEffect(() => {
        const initial = getReviewState();
        const seen = new Set(initial.pending.map(change => change.id));
        let loaded = initial.loaded;
        return subscribeReview(() => {
            const state = getReviewState();
            const fresh = newPendingIds(seen, state.pending);
            fresh.forEach(id => seen.add(id));
            // The load that brings in stored changes is a baseline, not an arrival.
            const isLoad = !loaded && state.loaded;
            loaded = state.loaded;
            if (fresh.length > 0 && !isLoad) openRef.current();
        });
    }, []);
}
