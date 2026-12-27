/**
 * NSFW Scan Hook
 * 
 * Handles retroactive NSFW tagging of models on initial load.
 * Uses the detectNSFW utility to identify and tag/untag models.
 */

import { useEffect, useRef } from 'react';
import { Model } from '../types';
import { detectNSFW } from '../utils/nsfw';
import { applyScanResults, isMarkedNsfw } from '../utils/nsfwOverride';

/** Longest stretch of scanning before yielding to the UI. */
const NSFW_SLICE_MS = 8;

interface UseNSFWScanOptions {
    /** Current models in the database */
    models: Model[];
    /** Whether the app is still loading */
    isLoading: boolean;
    /** Custom NSFW keywords from settings */
    customNSFWKeywords: string[];
    /** Function to update models */
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    /** Logging function */
    addConsoleLog: (message: string) => void;
}

/**
 * Retroactively scan models for NSFW content on initial load.
 * This runs once when models are loaded to ensure old models get tagged
 * and fixes false positives by re-evaluating all models.
 * Models the user flagged or unflagged by hand (`nsfwOverride`) are left alone.
 */
export function useNSFWScan({
    models,
    isLoading,
    customNSFWKeywords,
    setModels,
    addConsoleLog,
}: UseNSFWScanOptions) {
    const hasRunNSFWScan = useRef(false);

    const unmounted = useRef(false);
    useEffect(() => {
        unmounted.current = false;
        return () => { unmounted.current = true; };
    }, []);

    useEffect(() => {
        // Only run once after initial load
        if (hasRunNSFWScan.current || models.length === 0 || isLoading) return;
        hasRunNSFWScan.current = true;

        // Re-evaluate ALL models to catch new ones and fix false positives. The scan is cut into
        // short slices so the first screen stays responsive; it used to run as one long task.
        // (It is deliberately not cancelled when `models` changes: the result is applied by id.)
        const snapshot = models;
        const keywords = customNSFWKeywords || [];

        const scan = async () => {
            // Only the verdict is kept, not a copy of the model: it may be edited while the scan runs.
            const results = new Map<string, boolean>();
            let flagged = 0;
            let sliceStart = performance.now();

            for (const model of snapshot) {
                if (!model.nsfwOverride) {
                    const { isNSFW } = detectNSFW(model, keywords);
                    if (isNSFW !== isMarkedNsfw(model)) {
                        results.set(model.id, isNSFW);
                        if (isNSFW) flagged++;
                    }
                }

                if (performance.now() - sliceStart > NSFW_SLICE_MS) {
                    await new Promise<void>(resolve => setTimeout(resolve, 0));
                    if (unmounted.current) return;
                    sliceStart = performance.now();
                }
            }

            if (results.size === 0) return;
            if (flagged > 0) {
                addConsoleLog(`[NSFW Scan] Tagged ${flagged} models as NSFW`);
            }
            if (results.size > flagged) {
                addConsoleLog(`[NSFW Scan] Untagged ${results.size - flagged} false positives`);
            }
            setModels(prev => applyScanResults(prev, results));
        };

        void scan();
    }, [models, models.length, isLoading, customNSFWKeywords, setModels, addConsoleLog]);

    /**
     * Reset the scan flag to allow re-scanning (useful for testing or manual trigger)
     */
    const resetScan = () => {
        hasRunNSFWScan.current = false;
    };

    return { resetScan };
}
