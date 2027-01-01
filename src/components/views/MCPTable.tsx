import React, { useRef, useState, useLayoutEffect, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';
import { MCPServer } from '../../types';
import { MCPRow } from './MCPRow';
import { useRowNavigation } from '../table/useRowNavigation';
import { MCPTableHeader, MCPSortKey } from './MCPTableHeader';

/**
 * MCP Servers table — visually identical to ModelTable.
 *   - Sticky sortable header (12-col grid)
 *   - Virtualized rows via @tanstack/react-virtual (matches Models)
 *   - Same border-x / rounded-t-2xl / rounded-b-2xl card treatment
 *   - Same spacer between header and first row
 *   - Same scroll-to-top button behavior
 *
 * Differences are content-only: column titles and row cells render MCP
 * fields instead of Model fields. Layout dimensions are identical so
 * switching tabs doesn't shift anything on the page.
 */

export interface MCPTableProps {
    /** One page, already sorted (see utils/mcpListLogic). */
    servers: MCPServer[];
    sortKey: MCPSortKey | 'match';
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: MCPSortKey, direction: 'asc' | 'desc') => void;
    onOpen: (server: MCPServer, element?: HTMLElement) => void;
    theme: 'light' | 'dark';

    activeServerId?: string | null;
    onToggleFavorite?: (id: string) => void;
}

export function MCPTable({
    servers,
    sortKey,
    sortDirection,
    onSortChange,
    onOpen,
    theme,
    activeServerId,
    onToggleFavorite,
}: MCPTableProps) {
    const parentRef = useRef<HTMLDivElement>(null);
    const [offsetTop, setOffsetTop] = useState(0);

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

    const rowVirtualizer = useVirtualizer({
        count: servers.length,
        getScrollElement: () => document.getElementById('root'),
        estimateSize: () => 64,
        overscan: 10,
        scrollMargin: offsetTop,
    });

    const totalSize = rowVirtualizer.getTotalSize();
    const virtualItems = rowVirtualizer.getVirtualItems();

    // Keyboard navigation
    const focusedIndex = useRowNavigation({
        rowCount: servers.length,
        scrollToRow: index => rowVirtualizer.scrollToIndex(index, { align: 'auto' }),
        onOpenRow: index => onOpen(servers[index], parentRef.current?.querySelector(`[data-index="${index}"]`) as HTMLElement),
    });

    const borderColor = 'border-border';
    const bgColor = 'bg-bg';

    // Back-to-top
    const { t } = useTranslation();
    const [showBackToTop, setShowBackToTop] = useState(false);
    useEffect(() => {
        const handleScroll = () => {
            const root = document.getElementById('root');
            if (root) setShowBackToTop(root.scrollTop > 500);
        };
        const root = document.getElementById('root');
        if (root) {
            root.addEventListener('scroll', handleScroll);
            handleScroll();
        }
        return () => {
            const root = document.getElementById('root');
            if (root) root.removeEventListener('scroll', handleScroll);
        };
    }, []);

    return (
        <div className="w-full">
            {/* Table Header - Sticky. Offset = title-bar height + 4rem toolbar
                (parity with ModelTable, works in Electron + browser). Flat top
                merges with the active tab. */}
            <div className={`sticky top-[calc(var(--titlebar-h)_+_4rem)] z-20 ${bgColor} ${borderColor} border-t border-x`}>
                <MCPTableHeader
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSortChange={onSortChange}
                    theme={theme}
                />
            </div>

            {/* Spacer between header and first row */}
            <div className={`h-4 ${borderColor} border-x ${bgColor}`} />

            {/* Virtualized body */}
            <div
                ref={parentRef}
                className={`p-2 relative ${borderColor} border-x ${bgColor}`}
                style={{ height: `${totalSize}px`, minHeight: '200px' }}
            >
                {virtualItems.map((virtualRow) => {
                    const s = servers[virtualRow.index];
                    return (
                        <div
                            key={`${s.id}-${virtualRow.index}`}
                            data-index={virtualRow.index}
                            ref={rowVirtualizer.measureElement}
                            style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                paddingLeft: '0.5rem',
                                paddingRight: '0.5rem',
                                transform: `translateY(${virtualRow.start - offsetTop}px)`,
                            }}
                        >
                            <div className="pb-2">
                                <MCPRow
                                    server={s}
                                    onOpen={onOpen}
                                    isActive={activeServerId === s.id}
                                    isFocused={focusedIndex === virtualRow.index}
                                    onToggleFavorite={onToggleFavorite}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Footer cap (matches ModelTable) */}
            <div className={`${borderColor} border-x border-b rounded-b-2xl ${bgColor}`}>
                <div className="h-2" />
            </div>

            {/* Scroll-to-top — fixed overlay mirroring the sidebar|table|detail
                columns so the button stays centered over the table. */}
            <div className="fixed bottom-8 inset-x-0 z-50 px-4 pointer-events-none">
                <div className="flex gap-5">
                    <div className="hidden lg:block lg:w-72 flex-shrink-0" />
                    <div className={`flex-1 flex justify-center ${activeServerId ? 'lg:w-3/5' : 'w-full'}`}>
                        <button
                            onClick={() => document.getElementById('root')?.scrollTo({ top: 0, behavior: 'smooth' })}
                            className={`pointer-events-auto p-3 rounded-full shadow-lg transition-all duration-300 transform border border-white/20 bg-accent text-white hover:opacity-90 ${showBackToTop ? 'translate-y-0 opacity-100' : 'translate-y-20 opacity-0 pointer-events-none'}`}
                            title={t('table.scrollToTop', { defaultValue: 'Scroll to top' })}
                            aria-label={t('table.scrollToTop', { defaultValue: 'Scroll to top' })}
                        >
                            <ArrowUp size={20} />
                        </button>
                    </div>
                    {activeServerId && <div className="hidden lg:block lg:w-2/5 flex-shrink-0" />}
                </div>
            </div>
        </div>
    );
}
