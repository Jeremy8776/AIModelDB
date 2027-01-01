import { useState, useEffect, useRef, useCallback } from 'react';
import { Model, ApiDir } from '../types';
import { useSettings } from '../context/SettingsContext';
import { DEFAULT_API_DIR } from '../services/api';
import {
    saveModels as saveModelsToIDB,
    applyModelChanges,
    loadModels as loadModelsFromIDB,
    clearModels as clearModelsFromIDB,
    saveMetadata,
    loadMetadata,
    deleteDatabase,
    closeDatabase,
    migrateFromLocalStorage
} from '../services/storage';
import { clearSyncCursors } from '../services/sync/syncCursor';
import { restoreStoredModels } from '../utils/storedModelRepair';
import { diffModels, shouldRewriteAll } from '../services/storage/modelDiff';
import { readFailure, readWithRetry } from '../services/storage/readWithRetry';
import { createSaveQueue, type SaveQueue } from '../services/storage/saveQueue';

const SAVE_DELAY_MS = 500;
const LONGEST_WAIT_MS = 5000;

/**
 * Hook for persisting models to IndexedDB (primary) with localStorage fallback
 * Handles migration from localStorage for existing users
 *
 * A database that cannot be read sets `loadError`. Nothing is saved then, because a save would
 * replace the records on disk. `startWith` is the user's way out.
 */
export function useModelPersistence() {
    const { settings } = useSettings();
    const [models, setModels] = useState<Model[]>([]);
    const [lastSync, setLastSync] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [loadingProgress, setLoadingProgress] = useState<{ current: number; total: number } | null>(null);
    const [apiConfig, setApiConfig] = useState<ApiDir>(DEFAULT_API_DIR);
    const [loadError, setLoadError] = useState<string | null>(null);
    const storageType = useRef<'indexeddb' | 'localstorage'>('indexeddb');

    const lastSavedModels = useRef<Model[]>([]);

    const initialized = useRef(false);
    const pendingSave = useRef<{ timer: ReturnType<typeof setTimeout>; since: number } | null>(null);
    /** The list on disk is unknown: replace all of it, not only the differences. */
    const rewriteAll = useRef(false);

    // Synchronize internal apiConfig with SettingsContext
    useEffect(() => {
        try {
            if (settings?.apiConfig) {
                setApiConfig(settings.apiConfig);
            }
        } catch { /* best-effort cleanup — ignore failures */ }
    }, [settings?.apiConfig]);

    // Load from localStorage (fallback)
    const loadFromLocalStorage = useCallback((): { models: Model[]; lastSync: string | null } => {
        const savedModels = localStorage.getItem('aiModelDB_models');
        const lastSyncTime = localStorage.getItem('aiModelDB_lastSync');

        if (!savedModels) {
            return { models: [], lastSync: lastSyncTime };
        }

        const parsed: Model[] = JSON.parse(savedModels);
        return { models: restoreStoredModels(parsed), lastSync: lastSyncTime };
    }, []);

    // Load models on initial mount
    useEffect(() => {
        if (initialized.current) return;

        const loadModels = async () => {
            setLoadingProgress({ current: 0, total: 100 });
            if (typeof indexedDB === 'undefined') {
                storageType.current = 'localstorage';
                console.warn('[Persistence] IndexedDB not available, using localStorage');
                const local = loadFromLocalStorage();
                setModels(local.models);
                setLastSync(local.lastSync);
            } else {
                const migration = await migrateFromLocalStorage();
                if (migration.success && migration.modelCount > 0) {
                    console.log(`[Persistence] Migrated ${migration.modelCount} models from localStorage to IndexedDB`);
                }
                setLoadingProgress({ current: 50, total: 100 });

                const { stored, lastSync: storedSync } = await readWithRetry(async () => ({
                    stored: await loadModelsFromIDB(),
                    lastSync: await loadMetadata('lastSync').catch(() => null),
                }), closeDatabase);

                // Remember what is on disk, so the first save writes the repaired and dropped records and nothing else.
                lastSavedModels.current = stored;
                if (stored.length > 0) {
                    setModels(restoreStoredModels(stored));
                    setLastSync(storedSync);
                } else {
                    // An old localStorage list that could not be moved over. The first save tries again.
                    const local = loadFromLocalStorage();
                    setModels(local.models.length > 0 ? local.models : stored);
                    setLastSync(storedSync ?? local.lastSync);
                }
                console.log(`[Persistence] Loaded ${stored.length} models from IndexedDB`);
            }
            initialized.current = true;
        };

        loadModels()
            .catch(error => {
                // Not "empty": nothing is saved until a load worked or the user chose to start empty.
                console.error('[Persistence] Could not read the models:', error);
                setLoadError(readFailure(error));
            })
            .finally(() => {
                setIsLoading(false);
                setLoadingProgress(null);
            });
    }, [loadFromLocalStorage]);

    /**
     * The user gave up on the stored models, or has a backup of them. Snapshots stay. The next sync
     * reads every source in full, or records it has seen before would not come back.
     */
    const startWith = useCallback((replacement: Model[]) => {
        lastSavedModels.current = [];
        initialized.current = true;
        rewriteAll.current = true;
        setLoadError(null);
        setModels(restoreStoredModels(replacement));
        clearSyncCursors();
    }, []);

    const saveQueue = useRef<SaveQueue<Model[]> | null>(null);
    saveQueue.current ??= createSaveQueue<Model[]>(async (modelsToSave) => {
        if (modelsToSave === lastSavedModels.current && !rewriteAll.current) return;
        setIsSaving(true);
        try {
            if (storageType.current === 'indexeddb') {
                const changes = diffModels(lastSavedModels.current, modelsToSave);
                if (rewriteAll.current || shouldRewriteAll(lastSavedModels.current.length, modelsToSave.length, changes)) {
                    await saveModelsToIDB(modelsToSave);
                    console.log(`[Persistence] Saved ${modelsToSave.length} models to IndexedDB`);
                } else {
                    await applyModelChanges(changes.puts, changes.deletes);
                    console.log(`[Persistence] Saved ${changes.puts.length} changed, removed ${changes.deletes.length} models`);
                }
                // The list from before IndexedDB is kept as a backup, and is read again when the database is empty.
                // So it goes, once the save worked, when the user started over or removed every model.
                if (rewriteAll.current || modelsToSave.length === 0) localStorage.removeItem('aiModelDB_models');
            } else {
                localStorage.setItem('aiModelDB_models', JSON.stringify(modelsToSave));
            }
            lastSavedModels.current = modelsToSave;
            rewriteAll.current = false;
            setSaveError(null);
        } catch (error) {
            console.error('Error saving models:', error);
            setSaveError(error instanceof Error ? error.message : String(error));
        } finally {
            setIsSaving(false);
        }
    });

    /** Saves now, after any save that is still running. */
    const saveNow = useCallback(async (modelsToSave: Model[]) => {
        if (pendingSave.current) clearTimeout(pendingSave.current.timer);
        pendingSave.current = null;
        if (initialized.current) await saveQueue.current!.push(modelsToSave);
    }, []);

    // Public manual save function to bypass debounce
    const saveModelsNow = useCallback((modelsOverride?: Model[]) => saveNow(modelsOverride || models), [models, saveNow]);

    // Save when the list has been quiet for a moment. A sync changes it all the time, so there is also a longest wait.
    const latestModels = useRef(models);
    useEffect(() => {
        latestModels.current = models;
        if (!initialized.current || (models === lastSavedModels.current && !rewriteAll.current)) return;

        const since = pendingSave.current?.since ?? Date.now();
        if (pendingSave.current) clearTimeout(pendingSave.current.timer);
        const delay = Math.min(SAVE_DELAY_MS, Math.max(0, since + LONGEST_WAIT_MS - Date.now()));
        pendingSave.current = { since, timer: setTimeout(() => { void saveNow(latestModels.current); }, delay) };
    }, [models, saveNow]);

    // Closing the window, or unmounting, inside that wait would otherwise drop the last edit.
    useEffect(() => {
        const flush = () => {
            if (pendingSave.current) void saveNow(latestModels.current);
        };
        window.addEventListener('pagehide', flush);
        window.addEventListener('beforeunload', flush);
        return () => {
            window.removeEventListener('pagehide', flush);
            window.removeEventListener('beforeunload', flush);
            flush();
        };
    }, [saveNow]);

    // Save lastSync when it changes
    useEffect(() => {
        if (!initialized.current || !lastSync) return;

        const saveLastSync = async () => {
            try {
                if (storageType.current === 'indexeddb') {
                    await saveMetadata('lastSync', lastSync);
                }
                // Always save to localStorage as backup for quick access
                localStorage.setItem('aiModelDB_lastSync', lastSync);
            } catch (error) {
                console.error('Error saving lastSync:', error);
            }
        };

        saveLastSync();
    }, [lastSync]);

    /** A save that is still running must not put back what is about to be deleted. */
    const dropSaves = useCallback(async () => {
        if (pendingSave.current) clearTimeout(pendingSave.current.timer);
        pendingSave.current = null;
        await saveQueue.current!.settle();
    }, []);

    const clearAllModels = useCallback(async () => {
        await dropSaves();
        try {
            if (storageType.current === 'indexeddb') {
                await clearModelsFromIDB();
            }
            localStorage.removeItem('aiModelDB_models');
            lastSavedModels.current = [];
            setModels([]);
        } catch (error) {
            console.error('Error clearing models:', error);
        }
    }, [dropSaves]);

    const resetToDefault = useCallback(async () => {
        await dropSaves();
        try {
            if (storageType.current === 'indexeddb') {
                await clearModelsFromIDB();
            }
            localStorage.removeItem('aiModelDB_models');
            localStorage.removeItem('aiModelDB_lastSync');
            localStorage.removeItem('aiModelDB_apiConfig');
            lastSavedModels.current = [];
            setModels([]);
            setLastSync(null);
            setApiConfig(DEFAULT_API_DIR);
        } catch (error) {
            console.error('Error resetting to default:', error);
        }
    }, [dropSaves]);

    const hardResetDatabase = useCallback(async () => {
        await dropSaves();
        try {
            // Clear IndexedDB
            await deleteDatabase();
        } catch { /* best-effort cleanup — ignore failures */ }

        try {
            // Clear localStorage (except settings)
            const toRemove: string[] = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i) as string;
                // Wipe everything EXCEPT settings (to preserve keys/config)
                if (k && k.startsWith('aiModelDB_') && k !== 'aiModelDB_settings') {
                    toRemove.push(k);
                }
            }
            toRemove.forEach(k => localStorage.removeItem(k));
        } catch { /* best-effort cleanup — ignore failures */ }

        try {
            // Clear caches
            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map(k => caches.delete(k)));
            }
        } catch { /* best-effort cleanup — ignore failures */ }

        lastSavedModels.current = [];
        setModels([]);
        setLastSync(null);
        setApiConfig(DEFAULT_API_DIR);
    }, [dropSaves]);

    // Expose hard reset via custom event (cleaner than global window mutation)
    useEffect(() => {
        const onHardReset = async () => {
            await hardResetDatabase();
        };
        window.addEventListener('hard-reset', onHardReset as EventListener);
        return () => {
            window.removeEventListener('hard-reset', onHardReset as EventListener);
        };
    }, [hardResetDatabase]);

    return {
        models,
        setModels,
        lastSync,
        setLastSync,
        isLoading,
        isSaving,
        saveError,
        loadingProgress,
        apiConfig,
        setApiConfig,
        clearAllModels,
        resetToDefault,
        hardResetDatabase,
        loadError,
        startWith,
        saveModelsNow
    };
}
