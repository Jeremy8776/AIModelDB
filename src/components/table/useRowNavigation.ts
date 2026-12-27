/**
 * Keyboard control of the rows in the Models, MCP and Skills tables:
 * j / k or the arrows move, Enter opens, Space or x selects (Models only).
 *
 * The highlighted row is table state, not DOM focus, because the rows are
 * virtualised. That is why a dialog, a field or a focused button must win: the
 * shared guard decides (hooks/shortcutGuard).
 */
import { useEffect, useRef, useState } from 'react';
import { activationBlocked, shortcutBlocked } from '../../hooks/shortcutGuard';

interface RowNavigation {
    rowCount: number;
    scrollToRow: (index: number) => void;
    onOpenRow: (index: number) => void;
    /** Left out by a table whose rows cannot be selected. */
    onToggleRow?: (index: number) => void;
}

/** Returns the highlighted row, or -1. */
export function useRowNavigation(options: RowNavigation): number {
    const { rowCount } = options;
    const [focusedIndex, setFocusedIndex] = useState(-1);
    const latest = useRef({ ...options, focusedIndex });
    useEffect(() => {
        latest.current = { ...options, focusedIndex };
    });

    // A different list: the highlight would sit on another record.
    useEffect(() => setFocusedIndex(-1), [rowCount]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || shortcutBlocked(event)) return;
            const table = latest.current;
            const key = event.key.toLowerCase();

            const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' || key === 'k' ? -1 : 0;
            if (step !== 0) {
                event.preventDefault();
                if (table.rowCount === 0) return;
                const next = Math.max(0, Math.min(table.focusedIndex + step, table.rowCount - 1));
                table.focusedIndex = next; // a held key can come back before the next render
                setFocusedIndex(next);
                table.scrollToRow(next);
                return;
            }

            if (event.repeat || table.focusedIndex < 0 || table.focusedIndex >= table.rowCount) return;
            if (key === 'enter' && !activationBlocked(event)) {
                event.preventDefault();
                table.onOpenRow(table.focusedIndex);
            } else if (table.onToggleRow && (key === 'x' || (key === ' ' && !activationBlocked(event)))) {
                event.preventDefault();
                table.onToggleRow(table.focusedIndex);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    return focusedIndex;
}
