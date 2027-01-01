import React, { useRef, useState, useLayoutEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Skill } from '../../types';
import { SkillsRow } from './SkillsRow';
import { ScrollToTop } from '../table/ScrollToTop';
import { useRowNavigation } from '../table/useRowNavigation';
import { SkillsTableHeader, SkillSortKey } from './SkillsTableHeader';

/**
 * Skills table — virtualized, visually identical to ModelTable / MCPTable.
 * Same sticky flat-top header, same card chrome, same keyboard nav.
 */

export interface SkillsTableProps {
    /** One page, already sorted (see utils/skillListLogic). */
    skills: Skill[];
    sortKey: SkillSortKey | 'match';
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: SkillSortKey, direction: 'asc' | 'desc') => void;
    onOpen: (skill: Skill, element?: HTMLElement) => void;
    theme: 'light' | 'dark';
    activeSkillId?: string | null;
    onToggleFavorite?: (id: string) => void;
}

export function SkillsTable({
    skills,
    sortKey,
    sortDirection,
    onSortChange,
    onOpen,
    theme,
    activeSkillId,
    onToggleFavorite,
}: SkillsTableProps) {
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
        count: skills.length,
        getScrollElement: () => document.getElementById('root'),
        estimateSize: () => 64,
        overscan: 10,
        scrollMargin: offsetTop,
    });

    const totalSize = rowVirtualizer.getTotalSize();
    const virtualItems = rowVirtualizer.getVirtualItems();

    // Keyboard navigation
    const focusedIndex = useRowNavigation({
        rowCount: skills.length,
        scrollToRow: index => rowVirtualizer.scrollToIndex(index, { align: 'auto' }),
        onOpenRow: index => onOpen(skills[index], parentRef.current?.querySelector(`[data-index="${index}"]`) as HTMLElement),
    });

    const borderColor = 'border-border';
    const bgColor = 'bg-bg';

    return (
        <div className="w-full">
            {/* Sticky header offset = title-bar height + 4rem toolbar (parity with
                Models/MCP, works in Electron + browser). Flat top merges with the tab. */}
            <div className={`entity-table sticky top-[calc(var(--titlebar-h)_+_4rem)] z-20 ${bgColor} ${borderColor} border-t border-x`}>
                <SkillsTableHeader
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSortChange={onSortChange}
                    theme={theme}
                />
            </div>

            <div className={`h-4 ${borderColor} border-x ${bgColor}`} />

            <div
                ref={parentRef}
                className={`entity-table p-2 relative ${borderColor} border-x ${bgColor}`}
                style={{ height: `${totalSize}px`, minHeight: '200px' }}
            >
                {virtualItems.map((virtualRow) => {
                    const s = skills[virtualRow.index];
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
                                <SkillsRow
                                    skill={s}
                                    onOpen={onOpen}
                                    isActive={activeSkillId === s.id}
                                    isFocused={focusedIndex === virtualRow.index}
                                    onToggleFavorite={onToggleFavorite}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className={`${borderColor} border-x border-b rounded-b-2xl ${bgColor}`}>
                <div className="h-2" />
            </div>

            <ScrollToTop />
        </div>
    );
}
