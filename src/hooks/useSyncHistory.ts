import { useState, useEffect, useCallback } from 'react';
import { Model } from '../types';
import {
    getSnapshots, getSnapshotRecords, deleteSnapshot as deleteFromIDB, clearSnapshots as clearFromIDB, HistoryMeta,
} from '../services/storage/historyStorage';
import { SnapshotKind, SnapshotOrigin, SnapshotRecords, takeSnapshot } from '../services/storage/snapshots';

// Re-export for components. The list holds metadata only; records are read on restore.
export type { HistoryMeta as HistoryItem };

/** The list of snapshots, with the actions on it. Every action answers whether it worked; none throws. */
export function useSyncHistory() {
    const [history, setHistory] = useState<HistoryMeta[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const loadHistory = useCallback(async () => {
        try {
            setHistory(await getSnapshots());
        } catch (e) {
            console.error("Failed to load history", e);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadHistory();
    }, [loadHistory]);

    /** Resolves to false when the snapshot could not be saved: then there is no backup. */
    const snapshotList = useCallback(async <K extends SnapshotKind>(
        kind: K, records: SnapshotRecords[K][], description: string, origin: SnapshotOrigin, keep?: string,
    ): Promise<boolean> => {
        try {
            await takeSnapshot(kind, records, { description, origin, keep });
        } catch (e) {
            console.error("Failed to save snapshot", e);
            return false;
        }
        await loadHistory();
        return true;
    }, [loadHistory]);

    /** The models before a sync or an AI validation. */
    const saveSnapshot = useCallback((models: Model[], description: string) => snapshotList('model', models, description, 'sync'), [snapshotList]);

    /** The records of a snapshot. Null when it cannot be read. */
    const readSnapshot = useCallback(async <T = Model>(id: string): Promise<T[] | null> => {
        try {
            return await getSnapshotRecords<T>(id);
        } catch (e) {
            console.error("Failed to restore", e);
            return null;
        }
    }, []);

    const clearHistory = useCallback(async () => {
        try {
            await clearFromIDB();
            setHistory([]);
        } catch (e) {
            console.error("Failed to clear history", e);
        }
    }, []);

    const deleteSnapshot = useCallback(async (id: string) => {
        try {
            await deleteFromIDB(id);
            await loadHistory();
        } catch (e) {
            console.error("Failed to delete snapshot", e);
        }
    }, [loadHistory]);

    return { history, isLoading, saveSnapshot, snapshotList, readSnapshot, clearHistory, deleteSnapshot };
}
