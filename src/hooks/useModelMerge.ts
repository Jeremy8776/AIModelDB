import { useState, useRef, useCallback, useEffect } from 'react';
import { Model } from '../types';
import { useSettings } from '../context/SettingsContext';
import { toNormalizedModel } from '../utils/importNormalization';
import { dedupe, performMergeBatch } from '../utils/mergeLogic';
import { useIgnoreList } from './useIgnoreList';

/**
 * Merges synced or imported models into the database.
 *
 * The merge runs on the main thread. `performMergeBatch` is index based (tens of
 * milliseconds for thousands of records), so a web worker no longer pays for
 * itself: structured-cloning the whole list to the worker and back cost more than
 * the merge, and the result then had to be merged a second time on the main thread
 * to reconcile concurrent edits.
 */
export function useModelMerge(
    models: Model[],
    setModels: React.Dispatch<React.SetStateAction<Model[]>>,
    onSaveModelsNow?: (models: Model[]) => Promise<void>
) {
    const { settings } = useSettings();
    const { restore } = useIgnoreList('ignoredModels');
    const [lastMergeStats, setLastMergeStats] = useState<{ added: number; updated: number; duplicates?: number } | null>(null);

    const modelsRef = useRef(models);
    useEffect(() => {
        modelsRef.current = models;
    }, [models]);

    // Ref keeps mergeList stable when the save callback changes identity.
    const saveCallbackRef = useRef(onSaveModelsNow);
    useEffect(() => {
        saveCallbackRef.current = onSaveModelsNow;
    }, [onSaveModelsNow]);

    const autoMergeDuplicates = settings.autoMergeDuplicates ?? false;

    const mergeList = useCallback((incomingList: Model[], matchByName = autoMergeDuplicates, collapseStored = false) => {
        if (!incomingList || incomingList.length === 0) return;
        try {
            const base = modelsRef.current;
            // A full sync also collapses duplicates that earlier syncs left in the stored
            // list (the same model saved once per source). It does so again after the merge:
            // the fresh records can bring the repository that shows two rows are one model.
            const mergeInto = (list: Model[]) => {
                const merged = performMergeBatch(collapseStored ? dedupe(list) : list, incomingList, matchByName);
                return collapseStored ? { ...merged, models: dedupe(merged.models) } : merged;
            };
            const result = mergeInto(base);
            // Usually nothing else touched the list, so the merge result is final. If a queued
            // update changed it meanwhile, redo the merge against the latest list instead.
            setModels(prev => (prev === base ? result.models : mergeInto(prev).models));
            setLastMergeStats({ added: result.added, updated: result.updated, duplicates: result.duplicates });
            if (saveCallbackRef.current) void saveCallbackRef.current(result.models);
        } catch (err) {
            console.error('Model merge failed:', err);
        }
    }, [autoMergeDuplicates, setModels]);

    const mergeInModels = useCallback((incomingList: Model[], options?: { matchByName?: boolean; collapseStored?: boolean }) => {
        mergeList(incomingList, options?.matchByName ?? autoMergeDuplicates, options?.collapseStored === true);
    }, [mergeList, autoMergeDuplicates]);

    const importModels = useCallback((newModels: Model[]) => {
        const normalized = (newModels || []).map((m, idx) => toNormalizedModel(m, idx));
        restore(normalized); // the user asked for these, also when they deleted one of them before
        mergeList(normalized);
    }, [mergeList, restore]);

    return {
        importModels,
        mergeInModels,
        lastMergeStats,
        setLastMergeStats
    };
}
