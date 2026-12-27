/**
 * The toast after records were merged into the database, for both a sync and an import.
 *
 * Both end in the same merge, which only reports counts. A sync also leaves a summary, so a
 * merge with a summary is a sync and a merge without one is an import.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { ImportToastData } from './useModalState';
import type { SyncSummary } from './useSyncState';

interface MergeStats {
    added: number;
    updated: number;
    duplicates?: number;
}

interface MergeToastOptions {
    lastMergeStats: MergeStats | null;
    syncSummary: SyncSummary | null;
    setSyncSummary: (summary: SyncSummary | null) => void;
    setImportToast: (toast: ImportToastData | null) => void;
    addConsoleLog: (message: string) => void;
}

/** Returns `noteImport`: call it with the number of records just before importing them. */
export function useMergeToast({ lastMergeStats, syncSummary, setSyncSummary, setImportToast, addConsoleLog }: MergeToastOptions) {
    const importedCount = useRef(0);
    const shown = useRef<MergeStats | null>(null);

    useEffect(() => {
        // Clearing the summary runs this again for a merge whose toast is already up.
        if (!lastMergeStats || shown.current === lastMergeStats) return;
        shown.current = lastMergeStats;
        const { added, updated } = lastMergeStats;

        if (!syncSummary) {
            setImportToast({ scope: 'import', found: importedCount.current, added, updated, flagged: 0, duplicates: lastMergeStats.duplicates });
            return;
        }

        // Duplicates between the sources, and with records already in the database.
        const duplicates = (syncSummary.duplicates ?? 0) + (lastMergeStats.duplicates ?? 0);
        setImportToast({ scope: 'sync', found: syncSummary.found, added, updated, flagged: syncSummary.flagged, duplicates });
        setSyncSummary(null);
        if (updated > 0) addConsoleLog(`Update complete: ${updated} models updated with new data`);
        if (duplicates > 0) addConsoleLog(`Sync found ${duplicates} models already present in database`);
    }, [lastMergeStats, syncSummary, setSyncSummary, setImportToast, addConsoleLog]);

    return useCallback((count: number) => {
        importedCount.current = count;
        // A sync that found nothing leaves its summary behind, and it must not claim this merge.
        setSyncSummary(null);
    }, [setSyncSummary]);
}
