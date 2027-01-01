/**
 * The table of the Models, MCP and Skills tabs: sticky header, virtual rows, selection,
 * keyboard and "scroll to top". A tab only gives its columns and its row (see EntityRow).
 *
 * Invariants:
 *  - It scrolls with `#root`, not in a box of its own. The rows need to know how far down the
 *    page the table starts.
 *  - For a screen reader it is one grid: the title row is row 1, and `aria-rowcount` also
 *    counts the rows that are not drawn.
 *  - The current row stays drawn when it is scrolled away. Else it would lose the focus.
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { EntityTableHeader, type EntityColumn, type TableSort } from './EntityTableHeader';
import type { RowState } from './EntityRow';
import { ScrollToTop } from './ScrollToTop';
import { useRowNavigation } from './useRowNavigation';

/** Row height and the gap under it, until the row is measured. */
const ROW_HEIGHT = 64;
/** Keeps the row that the keys reach clear of the selection bar. */
const SPACE_BELOW = 80;

const scroller = () => document.getElementById('root');

/** What every tab passes on to its table. */
export interface TableProps<T, S extends string> {
    /** One page, already in order. */
    rows: T[];
    sort: TableSort<S>;
    selection: {
        selectedIds: ReadonlySet<string>;
        select: (record: T, selected: boolean) => void;
        selectPage: (selected: boolean) => void;
    };
    /** The record in the detail panel. */
    activeId: string | null;
    onOpen: (record: T) => void;
    theme: 'light' | 'dark';
}

interface EntityTableProps<T, S extends string> extends TableProps<T, S> {
    label: string;
    columns: EntityColumn<S>[];
    renderRow: (record: T, state: RowState<T>) => ReactNode;
    /** When more rows are still to come. */
    totalRows?: number;
    footer?: ReactNode;
}

export function EntityTable<T extends { id: string }, S extends string>({
    rows, sort, selection, activeId, onOpen, theme, label, columns, renderRow, totalRows = rows.length, footer,
}: EntityTableProps<T, S>) {
    const headerRef = useRef<HTMLDivElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [place, setPlace] = useState({ top: 0, covered: 0 });

    useLayoutEffect(() => {
        const measure = () => {
            const root = scroller();
            if (!root || !bodyRef.current || !headerRef.current) return;
            setPlace({
                top: bodyRef.current.getBoundingClientRect().top + root.scrollTop,
                // The toolbar and the header lie over the rows at the top of the window.
                covered: (parseFloat(getComputedStyle(headerRef.current).top) || 0) + headerRef.current.offsetHeight,
            });
        };
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, []);

    const { selectedIds, select, selectPage } = selection;
    const { currentIndex, setCurrentRow } = useRowNavigation({
        rows,
        scrollToRow: index => virtualizer.scrollToIndex(index, { align: 'auto' }),
        rowElement: index => bodyRef.current?.querySelector<HTMLElement>(`[data-index="${index}"] [role="row"]`) ?? null,
        onOpenRow: onOpen,
        onToggleRow: row => select(row, !selectedIds.has(row.id)),
    });

    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: scroller,
        estimateSize: () => ROW_HEIGHT,
        overscan: 10,
        scrollMargin: place.top,
        scrollPaddingStart: place.covered,
        scrollPaddingEnd: SPACE_BELOW,
        rangeExtractor: useCallback((range: Range) => {
            const drawn = defaultRangeExtractor(range);
            return currentIndex < 0 || drawn.includes(currentIndex) ? drawn : [...drawn, currentIndex].sort((a, b) => a - b);
        }, [currentIndex]),
    });
    const drawnRows = virtualizer.getVirtualItems();
    const tabStop = currentIndex >= 0 ? currentIndex : virtualizer.range?.startIndex ?? 0;
    const frame = 'border-x border-border bg-bg';

    return (
        <div className="w-full">
            <div role="grid" aria-label={label} aria-rowcount={totalRows + 1} aria-multiselectable="true">
                {/* Sticks right under the toolbar: the title bar (none in a browser) and 4rem. The
                    flat top joins the open tab. */}
                <div ref={headerRef} role="rowgroup" className={`entity-table sticky top-[calc(var(--titlebar-h)_+_4rem)] z-20 border-t ${frame}`}>
                    <EntityTableHeader
                        columns={columns}
                        sort={sort}
                        isPageSelected={rows.length > 0 && rows.every(row => selectedIds.has(row.id))}
                        onSelectPage={selectPage}
                        theme={theme}
                    />
                </div>

                <div role="presentation" className={`h-4 ${frame}`} />

                <div
                    ref={bodyRef}
                    role="rowgroup"
                    className={`entity-table relative min-h-[200px] p-2 ${frame}`}
                    style={{ height: `${virtualizer.getTotalSize()}px` }}
                >
                    {drawnRows.map(({ index, start }) => {
                        const row = rows[index];
                        return (
                            <div
                                key={`${row.id}-${index}`}
                                role="presentation"
                                data-index={index}
                                ref={virtualizer.measureElement}
                                className="absolute start-0 top-0 w-full px-2 pb-2"
                                style={{ transform: `translateY(${start - place.top}px)` }}
                            >
                                {renderRow(row, {
                                    index,
                                    isActive: activeId === row.id,
                                    isSelected: selectedIds.has(row.id),
                                    tabIndex: index === tabStop ? 0 : -1,
                                    onOpen,
                                    onSelect: select,
                                    onFocusRow: setCurrentRow,
                                })}
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className={`rounded-b-2xl border-b ${frame}`}>{footer ?? <div className="h-2" />}</div>

            <ScrollToTop aboveBar={selectedIds.size > 0} />
        </div>
    );
}
