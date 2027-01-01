/**
 * Model Table Component
 * 
 * Main table component displaying the list of AI models.
 * Includes sortable header, model rows, and lazy loading sentinel.
 * 
 * @module ModelTable
 */

import React, { useRef, useState, useLayoutEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Model } from '../../types';
import type { ModelSortKey } from '../../utils/filterLogic';
import { ModelRow } from '../ModelRow';
import { TableHeader } from './TableHeader';
import { LazyLoadSentinel } from './LazyLoadSentinel';
import { ScrollToTop } from './ScrollToTop';
import { useRowNavigation } from './useRowNavigation';

/**
 * Props for the ModelTable component
 */
export interface ModelTableProps {
    models: Model[];
    sortKey: ModelSortKey | 'match';
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: ModelSortKey, direction: 'asc' | 'desc') => void;
    onModelOpen: (model: Model, element?: HTMLElement) => void;
    hasMore: boolean;
    sentinelRef: React.RefObject<HTMLDivElement | null>;
    displayCount: number;
    totalCount: number;
    theme: 'light' | 'dark';

    // Selection
    selectedIds?: Set<string>;
    onSelect?: (model: Model, selected: boolean) => void;
    onSelectAll?: (selected: boolean) => void;
    onToggleFavorite?: (model: Model) => void;
    onToggleNSFWFlag?: (model: Model) => void;
    activeModelId?: string | null;
}

export function ModelTable({
    models,
    sortKey,
    sortDirection,
    onSortChange,
    onModelOpen,
    hasMore,
    sentinelRef,
    displayCount,
    totalCount,
    theme,
    selectedIds,
    onSelect,
    onSelectAll,
    onToggleFavorite,
    onToggleNSFWFlag,
    activeModelId
}: ModelTableProps) {
    // Styling based on theme
    const bgCard = 'border-border bg-bg-card';

    // Ref for the table body container to measure offset
    const parentRef = useRef<HTMLDivElement>(null);
    const [offsetTop, setOffsetTop] = useState(0);

    // Measure the offset of the table relative to the scroll container (#root)
    useLayoutEffect(() => {
        const updateOffset = () => {
            if (parentRef.current) {
                const scrollEl = document.getElementById('root');
                if (scrollEl) {
                    const rect = parentRef.current.getBoundingClientRect();
                    setOffsetTop(rect.top + scrollEl.scrollTop);
                }
            }
        };

        updateOffset();
        window.addEventListener('resize', updateOffset);
        return () => window.removeEventListener('resize', updateOffset);
    }, []);

    // Virtualizer
    const rowVirtualizer = useVirtualizer({
        count: models.length,
        getScrollElement: () => document.getElementById('root'),
        estimateSize: () => 64, // Estimated row height + gap
        overscan: 10,
        scrollMargin: offsetTop,
    });

    const totalSize = rowVirtualizer.getTotalSize();
    const virtualItems = rowVirtualizer.getVirtualItems();

    // Keyboard navigation
    const focusedIndex = useRowNavigation({
        rowCount: models.length,
        scrollToRow: index => rowVirtualizer.scrollToIndex(index, { align: 'auto' }),
        onOpenRow: index => onModelOpen(models[index], parentRef.current?.querySelector(`[data-index="${index}"]`) as HTMLElement),
        onToggleRow: index => onSelect?.(models[index], !selectedIds?.has(models[index].id)),
    });

    // Check if all visible models are selected
    const isAllSelected = models.length > 0 && selectedIds && models.every(m => selectedIds.has(m.id));

    // Extract border color for split styling
    const borderColor = 'border-border';
    const bgColor = 'bg-bg';

    return (
        <div className="w-full">
            {/* Table Header - Sticky. Offset = title-bar height + 4rem toolbar, so
                it butts exactly against the toolbar in both Electron (--titlebar-h:2rem)
                and browser (--titlebar-h:0). No gap for rows to bleed through. Flat top
                edge merges with the active entity tab. */}
            <div className={`entity-table sticky top-[calc(var(--titlebar-h)_+_4rem)] z-20 ${bgColor} ${borderColor} border-t border-x`}>
                <TableHeader
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSortChange={onSortChange}
                    theme={theme}
                    isAllSelected={!!isAllSelected}
                    onSelectAll={onSelectAll}
                />
            </div>

            {/* Spacer for proper visual separation between header and first row */}
            <div className={`h-4 ${borderColor} border-x ${bgColor}`}></div>

            {/* Table Body - Virtualized */}
            <div
                ref={parentRef}
                className={`entity-table p-2 relative ${borderColor} border-x ${bgColor}`}
                style={{
                    height: `${totalSize}px`,
                    minHeight: '200px',
                }}
            >
                {virtualItems.map((virtualRow) => {
                    const m = models[virtualRow.index];
                    const isSelected = selectedIds?.has(m.id);

                    return (
                        <div
                            key={`${m.source}-${m.id}-${virtualRow.index}`}
                            data-index={virtualRow.index}
                            ref={rowVirtualizer.measureElement}
                            style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                paddingLeft: '0.5rem', // Match p-2 (0.5rem) from container
                                paddingRight: '0.5rem',
                                transform: `translateY(${virtualRow.start - offsetTop}px)`,
                            }}
                        >
                            <div className="pb-2">
                                <ModelRow
                                    m={m}
                                    onOpen={onModelOpen}
                                    isSelected={isSelected}
                                    isActive={activeModelId === m.id}
                                    onSelect={onSelect}
                                    isFocused={focusedIndex === virtualRow.index}
                                    onToggleFavorite={onToggleFavorite}
                                    onToggleNSFWFlag={onToggleNSFWFlag}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Lazy load sentinel - placed after the virtual list */}
            <div className={`${borderColor} border-x border-b rounded-b-2xl ${bgColor}`}>
                {hasMore && (
                    <div className="p-2 border-t border-transparent">
                        <LazyLoadSentinel
                            sentinelRef={sentinelRef}
                            displayCount={displayCount}
                            totalCount={totalCount}
                            theme={theme}
                        />
                    </div>
                )}
                {!hasMore && <div className="h-2"></div>}
            </div>

            <ScrollToTop />
        </div>
    );
}
