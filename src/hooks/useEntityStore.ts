import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { closeEntityDatabase, loadEntityRecord, saveEntityList } from '../services/storage/entityStorage';
import { readFailure, readWithRetry } from '../services/storage/readWithRetry';
import { clearSyncCursors } from '../services/sync/syncCursor';
import { showConfirmation } from '../utils/confirmation';

/**
 * Shared plumbing for the MCP and Skills stores, which both stream pages of
 * records in from many sources.
 *
 * useEntityList: the list state plus its persistence. It loads from IndexedDB
 * (migrating the old localStorage copy on first run) and saves after the list has
 * been quiet for `delayMs`, and when the window is hidden. localStorage could not
 * hold a full registry crawl (about 5 MB limit), which lost the list at restart.
 * It is still the fallback when an IndexedDB save fails. That copy carries its own
 * save time, so the next start loads whichever copy is newer. When both fail, the
 * user is told that the changes are only in memory. A list that cannot be read sets
 * `loadError` and is not saved, because a save would replace the records on disk.
 *
 * useBatchedMerge: collect incoming pages and merge them into state in one go
 * every `delayMs`, instead of one merge, one re-render and one full-list save
 * per page (an MCP sync is 100+ pages).
 */

const savedAtKey = (storageKey: string) => `${storageKey}_savedAt`;

/** The localStorage copy: a failed IndexedDB save, or (without a time) data from before IndexedDB. */
function readLocalCopy(storageKey: string): { value: unknown; savedAt: string } | null {
    try {
        const json = localStorage.getItem(storageKey);
        return json ? { value: JSON.parse(json), savedAt: localStorage.getItem(savedAtKey(storageKey)) || '' } : null;
    } catch {
        return null; // corrupt or unreadable: as if it were not there
    }
}

export function useEntityList<T>(storageKey: string, restore: (raw: unknown) => T[], delayMs = 800) {
    const { t } = useTranslation();
    const [items, setItems] = useState<T[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [persistError, setPersistError] = useState<string | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);

    const loaded = useRef(false);
    const latest = useRef<T[]>(items);
    const saved = useRef<T[] | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const write = useCallback(async () => {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
        const snapshot = latest.current;
        if (!loaded.current || snapshot === saved.current) return;
        saved.current = snapshot;
        try {
            await saveEntityList(storageKey, snapshot);
            try {
                localStorage.removeItem(storageKey);
                localStorage.removeItem(savedAtKey(storageKey));
            } catch { /* the copy is older than what was just saved, so it is never loaded */ }
            setPersistError(null);
        } catch (error) {
            // IndexedDB unavailable (e.g. a locked-down browser profile): fall back to localStorage.
            try {
                localStorage.setItem(storageKey, JSON.stringify(snapshot));
                localStorage.setItem(savedAtKey(storageKey), new Date().toISOString());
                setPersistError(null);
            } catch (fallbackError) {
                saved.current = null; // retry on the next change
                const message = (fallbackError instanceof Error ? fallbackError : error instanceof Error ? error : new Error(String(error))).message;
                console.error(`[Persist] Could not save "${storageKey}":`, message);
                setPersistError(message);
            }
        }
    }, [storageKey]);

    // Load once: the newer of IndexedDB and the localStorage copy.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            let stored: Awaited<ReturnType<typeof loadEntityRecord>> = null;
            const local = readLocalCopy(storageKey);
            if (typeof indexedDB !== 'undefined') {
                try {
                    stored = await readWithRetry(() => loadEntityRecord(storageKey), closeEntityDatabase);
                } catch (error) {
                    // A copy with a time was written after the last save that IndexedDB took, so it is complete.
                    if (!local?.savedAt) {
                        console.error(`[Persist] Could not read "${storageKey}":`, error);
                        if (cancelled) return;
                        setLoadError(readFailure(error));
                        setIsLoading(false);
                        return;
                    }
                }
            }
            // ISO times compare as text. A copy without a time loses to anything in IndexedDB.
            const useLocal = local !== null && (stored === null || local.savedAt > stored.savedAt);
            const raw = useLocal ? local.value : stored?.value ?? null;
            if (cancelled) return;
            const restored = restore(raw);
            // Already in IndexedDB unless it came from localStorage.
            saved.current = useLocal ? null : restored;
            latest.current = restored;
            loaded.current = true;
            setItems(prev => (prev.length === 0 ? restored : prev));
            setIsLoading(false);
            if (useLocal && (restored.length > 0 || local.savedAt)) void write(); // move the copy into IndexedDB now
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- restore is a stable module-level function
    }, [storageKey]);

    /** The user gave up on the stored list: the next save replaces it, and the next sync reads its sources in full. */
    const startEmpty = useCallback(() => {
        saved.current = null;
        loaded.current = true;
        setLoadError(null);
        setItems([]);
        clearSyncCursors();
    }, []);

    // Debounced save on change.
    useEffect(() => {
        latest.current = items;
        if (!loaded.current || items === saved.current) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { void write(); }, delayMs);
    }, [items, delayMs, write]);

    // Save right away when the window is hidden or the hook unmounts.
    useEffect(() => {
        const flush = () => { void write(); };
        window.addEventListener('pagehide', flush);
        window.addEventListener('beforeunload', flush);
        return () => {
            window.removeEventListener('pagehide', flush);
            window.removeEventListener('beforeunload', flush);
            flush();
        };
    }, [write]);

    // One notice per failure, not one per retry: the state only changes when the message does.
    useEffect(() => {
        if (!persistError) return;
        showConfirmation({
            type: 'error',
            title: t('app.saveFailedTitle'),
            message: t('app.saveFailedDesc'),
            onConfirm: () => { },
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a language change must not show it again
    }, [persistError]);

    return { items, setItems, isLoading, persistError, loadError, startEmpty };
}

export function useBatchedMerge<T>(
    setItems: React.Dispatch<React.SetStateAction<T[]>>,
    merge: (existing: T[], incoming: T[]) => T[],
    delayMs = 400
) {
    const buffer = useRef<T[]>([]);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mergeRef = useRef(merge);
    mergeRef.current = merge;

    const flush = useCallback(() => {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
        if (buffer.current.length === 0) return;
        const batch = buffer.current;
        buffer.current = [];
        setItems(prev => mergeRef.current(prev, batch));
    }, [setItems]);

    const enqueue = useCallback((incoming: T[]) => {
        if (incoming.length === 0) return;
        buffer.current.push(...incoming);
        if (!timer.current) timer.current = setTimeout(flush, delayMs);
    }, [flush, delayMs]);

    useEffect(() => flush, [flush]);

    return { enqueue, flush };
}
