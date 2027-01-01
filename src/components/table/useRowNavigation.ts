/**
 * Keyboard control of the rows in the Models, MCP and Skills tables: j / k or the arrows
 * move, Enter opens, Space or x selects.
 *
 * Invariants:
 *  - The keys work from anywhere on the page, so the listener is on the window. A dialog, a
 *    field or a focused button must win: the shared guard decides (hooks/shortcutGuard).
 *  - The current row has the DOM focus, so a screen reader reads it. It is the only row that
 *    the Tab key reaches.
 *  - The current row belongs to a record. When the list changes it follows the record, and
 *    when the record is gone there is no current row.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activationBlocked, shortcutBlocked } from '../../hooks/shortcutGuard';

interface RowNavigation<T> {
    rows: readonly T[];
    scrollToRow: (index: number) => void;
    /** The row in the page, or null while it is not drawn. */
    rowElement: (index: number) => HTMLElement | null;
    onOpenRow: (row: T) => void;
    onToggleRow: (row: T) => void;
}

export function useRowNavigation<T extends { id: string }>(options: RowNavigation<T>) {
    const { rows } = options;
    const [current, setCurrent] = useState<{ id: string; index: number } | null>(null);
    const currentIndex = useMemo(() => {
        if (current === null) return -1;
        return rows[current.index]?.id === current.id ? current.index : rows.findIndex(row => row.id === current.id);
    }, [rows, current]);

    const latest = useRef({ ...options, currentIndex });
    useEffect(() => {
        latest.current = { ...options, currentIndex };
    });

    /** For a row that got the focus in another way: the Tab key or a click. */
    const setCurrentRow = useCallback((index: number) => {
        const row = latest.current.rows[index];
        if (row) setCurrent({ id: row.id, index });
    }, []);

    // A key moved to a row. The row may only be drawn after the scroll, so try after each render.
    const focusWanted = useRef(false);
    useEffect(() => {
        if (!focusWanted.current) return;
        const element = options.rowElement(currentIndex);
        if (!element) return;
        focusWanted.current = false;
        element.focus({ preventScroll: true });
    });

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || shortcutBlocked(event)) return;
            const table = latest.current;
            const key = event.key.toLowerCase();

            const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' || key === 'k' ? -1 : 0;
            if (step !== 0) {
                event.preventDefault();
                if (table.rows.length === 0) return;
                const next = Math.max(0, Math.min(table.currentIndex + step, table.rows.length - 1));
                table.currentIndex = next; // a held key can come back before the next render
                focusWanted.current = true;
                setCurrent({ id: table.rows[next].id, index: next });
                table.scrollToRow(next);
                return;
            }

            const row = table.rows[table.currentIndex];
            if (event.repeat || !row) return;
            if (key === 'enter' && !activationBlocked(event)) {
                event.preventDefault();
                table.onOpenRow(row);
            } else if (key === 'x' || (key === ' ' && !activationBlocked(event))) {
                event.preventDefault();
                table.onToggleRow(row);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    return { currentIndex, setCurrentRow };
}
