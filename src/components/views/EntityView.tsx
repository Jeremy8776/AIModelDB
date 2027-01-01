/**
 * What a tab shows in place of its table: grey rows while the first records arrive, a way to
 * get data, or a way out of a search without results. The same rule on every tab.
 */
import type { ReactNode } from 'react';
import { SkeletonRow } from '../ModelRow';
import { SectionEmptyState } from '../SectionEmptyState';

interface EntityViewProps {
    /** Sources that failed. It stands above whatever else is shown. */
    banner?: ReactNode;
    /** A sync or the first read of the list is running. */
    isBusy: boolean;
    /** Records in the list, and how many of them pass the search and the filters. */
    total: number;
    shown: number;
    empty: { title: string; description: string };
    onSyncAll: () => void;
    onImportCustom: () => void;
    noMatches: ReactNode;
    /** The table. */
    children: ReactNode;
}

export function EntityView({ banner, isBusy, total, shown, empty, onSyncAll, onImportCustom, noMatches, children }: EntityViewProps) {
    return (
        <>
            {banner && <div className="mb-3">{banner}</div>}
            {shown > 0 ? children
                : isBusy ? <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <SkeletonRow key={i} />)}</div>
                    : total === 0 ? <SectionEmptyState {...empty} onSyncAll={onSyncAll} onImportCustom={onImportCustom} />
                        : noMatches}
        </>
    );
}
