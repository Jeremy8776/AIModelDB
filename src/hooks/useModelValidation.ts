/**
 * AI validation of the model database: provider checks, the running state for the UI, and
 * writing each finished batch into the records.
 *
 * The rules live in services: validationRun (batches, failures), validationApply (what may
 * change). The hook merges rows into the records as they are at that moment, so edits made
 * while a run is busy are kept.
 */
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Model, ApiDir } from '../types';
import { ValidationSummary, ValidationUpdateEvent } from '../types/validation';
import { PROVIDER_ERROR_TEXT, ProviderError, selectProvider, usableProviderKeys } from '../services/api/providers';
import type { ValidationRow } from '../services/validation';
import { applyValidation } from '../services/validationApply';
import { runValidation } from '../services/validationRun';

export type { ValidationSummary, ValidationUpdateEvent };

export interface ValidateDatabaseOptions {
    batchSize?: number;
    pauseMs?: number;
    maxBatches?: number;
    apiConfig?: ApiDir;
    preferredModelProvider?: string | null;
    modelsOverride?: Model[];
    /**
     * Called once, with the current records, before the first change is written. The answer
     * false stops the run with nothing changed.
     */
    beforeFirstChange?: (models: Model[], signal: AbortSignal) => Promise<boolean>;
}

export interface ValidateDatabaseResult {
    /** False when no record got a usable answer. */
    success: boolean;
    error?: string;
    summary?: ValidationSummary;
}

export function useModelValidation(
    models: Model[],
    setModels: React.Dispatch<React.SetStateAction<Model[]>>,
    apiConfig: ApiDir
) {
    const { t } = useTranslation();
    const [isValidating, setIsValidating] = useState(false);
    const [validationProgress, setValidationProgress] = useState<{ current: number, total: number } | null>(null);
    const [showValidationModal, setShowValidationModal] = useState(false);

    // The records as they are now, for the change log and the snapshot of a run started earlier.
    const modelsRef = useRef(models);
    useEffect(() => {
        modelsRef.current = models;
    }, [models]);

    /** The current run, or null. */
    const runRef = useRef<AbortController | null>(null);

    const describeError = (error: unknown): string => {
        if (!(error instanceof ProviderError)) return error instanceof Error ? error.message : String(error);
        const { provider, model = '' } = error.info;
        return t(`providerErrors.${error.kind}`, { defaultValue: PROVIDER_ERROR_TEXT[error.kind], provider, model });
    };

    const applyRows = (rows: Map<string, ValidationRow>): ValidationUpdateEvent[] => {
        const merge = (model: Model) => {
            const row = rows.get(model.id);
            return row ? applyValidation(model, row) : { model, changes: [] };
        };
        const changes = modelsRef.current.flatMap(model => merge(model).changes);
        // Merged again from `prev`: it can hold an edit that has not been rendered yet.
        if (changes.length > 0) setModels(prev => prev.map(model => merge(model).model));
        return changes;
    };

    const validateEntireDatabase = async (opts: ValidateDatabaseOptions = {}): Promise<ValidateDatabaseResult> => {
        if (runRef.current) {
            return { success: false, error: t('validation.alreadyRunning', { defaultValue: 'A validation is already running.' }) };
        }
        const provider = selectProvider(opts.apiConfig ?? apiConfig, opts.preferredModelProvider);
        if (!provider) return { success: false, error: t('validation.noProvidersTitle') };

        const run = new AbortController();
        runRef.current = run;
        setIsValidating(true);
        let snapshotTaken = false;
        try {
            const summary = await runValidation({
                models: opts.modelsOverride ?? modelsRef.current,
                provider,
                batchSize: opts.batchSize,
                pauseMs: opts.pauseMs,
                maxBatches: opts.maxBatches,
                signal: run.signal,
                describeError,
                onProgress: (current, total) => setValidationProgress({ current, total }),
                applyRows: async rows => {
                    if (!snapshotTaken) {
                        const goOn = await opts.beforeFirstChange?.(modelsRef.current, run.signal);
                        if (goOn === false) run.abort();
                        run.signal.throwIfAborted();
                        snapshotTaken = true;
                    }
                    return applyRows(rows);
                },
            });
            const nothingWorked = summary.modelsUpdated === 0 && (!!summary.cancelled || (summary.errors > 0 && summary.errors >= summary.totalModels));
            if (!nothingWorked) return { success: true, summary };
            const error = summary.cancelled
                ? t('validation.cancelled', { defaultValue: 'Validation stopped. Nothing was changed.' })
                : summary.errorMessage;
            return { success: false, error, summary };
        } catch (error) {
            console.error('Database validation error:', error);
            return { success: false, error: describeError(error) };
        } finally {
            runRef.current = null;
            setIsValidating(false);
            setValidationProgress(null);
        }
    };

    /** Stops the run and the request in progress. Batches already written stay. */
    const stopValidation = () => runRef.current?.abort();

    return {
        isValidating,
        validationProgress,
        stopValidation,
        hasConfiguredProviders: () => usableProviderKeys(apiConfig).length > 0,
        getEnabledProviders: () => usableProviderKeys(apiConfig),
        showValidationModal,
        openValidationModal: () => setShowValidationModal(true),
        closeValidationModal: () => setShowValidationModal(false),
        validateEntireDatabase
    };
}
