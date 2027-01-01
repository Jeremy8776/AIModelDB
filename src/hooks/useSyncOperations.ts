import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { safeText } from '../i18n/safeText';
import { Model, ApiDir } from '../types';
import { syncAllSources, syncWithLiveOptions } from '../services/syncService';
import type { SyncCallbacks as ServiceCallbacks, SyncOptions, SyncProgress, SyncResult } from '../services/syncService';
import { noteConfirmed } from '../services/recordHistory';
import { withoutIgnored } from '../services/sync/sourceGate';
import { withdrawBlockedModels } from '../services/sync/flaggedModels';
import { beginModelSync, endModelSync } from '../services/sync/syncSession';
import { LLM_CHECK_BATCH_SIZE } from '../services/api/filtering';
import { performMergeBatch } from '../utils/mergeLogic';
import { Settings } from '../context/SettingsContext';
import { isHostedBuild } from '../utils/hosted';
import { useAskUser } from './useAskUser';
import { useBackup, type SaveSnapshot } from './useBackup';
import type { SyncSummary } from './useSyncState';

interface SyncCallbacks {
    setIsSyncing: (syncing: boolean) => void;
    setSyncProgress: (progress: SyncProgress | null) => void;
    setSyncSummary: (summary: SyncSummary | null) => void;
    addConsoleLog: (msg: string) => void;
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    mergeInModels: (models: Model[], options?: { matchByName?: boolean; collapseStored?: boolean }) => void;
    setLastMergeStats: (stats: null) => void;
    setLastSync: (date: string) => void;
    setPage: (page: number) => void;
    setFlaggedModels: (models: Model[]) => void;
    setShowFlaggedModal: (show: boolean) => void;
    saveSnapshot: SaveSnapshot;
    setShowSync?: (show: boolean) => void;
}

interface UseSyncOperationsOptions {
    models: Model[];
    settings: Settings;
    callbacks: SyncCallbacks;
}

interface RunOptions {
    showSpinner?: boolean;
    /** Ignore the per-source cursors, and collapse duplicates that are already stored. */
    fullRefresh?: boolean;
    /** Runs when the sync has ended and the progress display is gone. */
    onEnd?: () => void;
}

type StartSync = (options: SyncOptions, callbacks: ServiceCallbacks) => Promise<SyncResult>;

/** How long the finished progress stays on screen. */
const SETTLE_MS = 1500;

/**
 * Hook for handling all sync-related operations
 * Extracts sync logic from AIModelDB for better modularity
 *
 * Only one Models sync runs at a time (services/sync/syncSession.ts). A second
 * request, from the button, a dialog or the keyboard, does nothing.
 */
export function useSyncOperations({ models, settings, callbacks }: UseSyncOperationsOptions) {
    const { t } = useTranslation();
    const ask = useAskUser();
    const {
        setIsSyncing,
        setSyncProgress,
        setSyncSummary,
        addConsoleLog,
        setModels,
        mergeInModels,
        setLastMergeStats,
        setLastSync,
        setPage,
        setFlaggedModels,
        setShowFlaggedModal,
        saveSnapshot,
        setShowSync
    } = callbacks;
    const backUp = useBackup(saveSnapshot);

    // A model deleted while the sync runs must not come back with the next source.
    const ignoredRef = useRef(settings.ignoredModels);
    useEffect(() => {
        ignoredRef.current = settings.ignoredModels;
    }, [settings.ignoredModels]);

    /** Shows how many models a paid check would send, and waits for the answer. */
    const confirmAiCheck = useCallback((modelCount: number, signal: AbortSignal) => ask({
        title: t('sync.aiSafetyCheckTitle', { defaultValue: 'Check new models with AI?' }),
        message: t('sync.aiSafetyCheckMessage', {
            defaultValue: '{{modelCount}} new models would be sent to your AI provider in {{requestCount}} requests. Your provider may charge for this. Without the check they are still filtered by keyword.',
            modelCount,
            requestCount: Math.ceil(modelCount / LLM_CHECK_BATCH_SIZE),
        }),
        confirmText: t('common.runCheck'),
        cancelText: t('common.skip'),
    }, signal), [ask, t]);

    const runSync = useCallback(async (
        start: StartSync,
        overrides: Partial<SyncOptions>,
        { showSpinner = true, fullRefresh = false, onEnd }: RunOptions
    ) => {
        const session = beginModelSync();
        if (!session) {
            addConsoleLog('A model sync is already running.');
            return;
        }
        const end = () => {
            endModelSync(session);
            setSyncProgress(null);
            if (showSpinner) setIsSyncing(false);
            onEnd?.();
        };

        try {
            if (showSpinner) setIsSyncing(true);
            setLastMergeStats(null);
            setSyncSummary(null);

            // Save a snapshot before sync (for rollback)
            const goOn = await backUp(models, safeText('settings.history.beforeSync', 'Pre-sync backup ({{total}} models)', { total: models.length }), session.signal);
            if (!goOn || session.signal.aborted) {
                addConsoleLog('Sync stopped before it started. Nothing was changed.');
                end();
                return;
            }
            const idsBeforeSync = new Set(models.map(model => model.id));

            const result = await start(
                {
                    dataSources: { ...settings.dataSources },
                    artificialAnalysisApiKey: settings.artificialAnalysisApiKey,
                    replicateApiKey: settings.replicateApiKey,
                    bedrockApiKey: settings.bedrockApiKey,
                    gitHubToken: settings.gitHubToken,
                    enableNSFWFiltering: settings.enableNSFWFiltering,
                    logNSFWAttempts: settings.logNSFWAttempts,
                    customNSFWKeywords: settings.customNSFWKeywords || [],
                    apiConfig: settings.apiConfig,
                    preferredModelProvider: settings.preferredModelProvider,
                    ignoredModels: settings.ignoredModels || [],
                    knownModels: models,
                    systemPrompt: settings.systemPrompt,
                    aiSafetyCheck: settings.aiSafetyCheck === true,
                    aiDiscoveryEnabled: settings.aiDiscoveryEnabled === true,
                    // Per-source cursors decide what is fetched; this switches them off.
                    fullRefresh: fullRefresh || settings.incrementalSync === false,
                    ...overrides
                },
                {
                    onProgress: setSyncProgress,
                    onLog: addConsoleLog,
                    abortSignal: session.signal,
                    onConfirmLLMCheck: modelCount => confirmAiCheck(modelCount, session.signal),
                    onModelsUpdate: (newModels) => {
                        // Same merge as the final pass: credit every source, fill blanks.
                        const wanted = withoutIgnored(newModels, ignoredRef.current);
                        noteConfirmed('models', wanted);
                        setModels(prev => performMergeBatch(prev || [], wanted, true).models);
                    },
                    onModelsBlocked: (blocked) => {
                        setModels(prev => withdrawBlockedModels(prev || [], blocked, idsBeforeSync));
                    }
                }
            );

            const complete = withoutIgnored(result.complete, ignoredRef.current);
            noteConfirmed('models', complete);
            const sourceErrors = result.sourceErrors ?? [];
            setSyncSummary({
                found: complete.length,
                flagged: result.flagged.length,
                duplicates: result.duplicates || 0,
                sourceErrors
            });
            if (sourceErrors.length > 0) {
                addConsoleLog(`Sync problems: ${sourceErrors.map(e => `${e.source}: ${e.message}`).join(' | ')}`);
            }

            if (result.cancelled) {
                addConsoleLog('Sync cancelled. Models from the sources that had finished were kept.');
            } else {
                // The same model arrives under a different id from each source, so a
                // sync always matches by name too, whatever the import setting says.
                mergeInModels(complete, { matchByName: true, collapseStored: fullRefresh });
                // Every source failing is not a sync.
                if (complete.length > 0 || sourceErrors.length === 0) setLastSync(new Date().toISOString());
                setPage(1);
            }

            if (result.flagged.length > 0) {
                setFlaggedModels(result.flagged);
                setShowFlaggedModal(true);
            }

            if (result.cancelled) end();
            else setTimeout(end, SETTLE_MS);
        } catch (error) {
            console.error("Error syncing models:", error);
            addConsoleLog(`Error syncing models: ${error instanceof Error ? error.message : String(error)}`);
            end();
        }
    }, [
        models, settings, setIsSyncing, setLastMergeStats, backUp, addConsoleLog,
        setSyncProgress, setModels, mergeInModels, setSyncSummary, setLastSync, setPage,
        setFlaggedModels, setShowFlaggedModal, confirmAiCheck
    ]);

    /**
     * Syncs model data from all configured sources
     */
    const syncAll = useCallback(async (showSpinner = true, syncOptions?: { fullRefresh?: boolean }) => {
        if (isHostedBuild()) return; // offline web build: no sync, also covers the keyboard shortcut
        await runSync(syncAllSources, {}, { showSpinner, fullRefresh: syncOptions?.fullRefresh === true });
    }, [runSync]);

    /**
     * Handles live sync with AI services and custom options
     */
    const handleLiveSync = useCallback(async (options?: {
        autoRefresh?: { enabled: boolean, interval: number, unit: string },
        minDownloadsBypass?: number,
        systemPrompt?: string,
        apiConfig?: ApiDir
    }) => {
        if (isHostedBuild()) return; // offline web build: no sync
        if (options?.systemPrompt && options?.apiConfig) {
            const { apiConfig, systemPrompt, autoRefresh, minDownloadsBypass } = options;
            await runSync(
                (syncOptions, serviceCallbacks) => syncWithLiveOptions(
                    { ...syncOptions, autoRefresh, minDownloadsBypass },
                    serviceCallbacks
                ),
                { apiConfig, systemPrompt },
                { onEnd: () => setShowSync?.(false) }
            );
        } else {
            await syncAll(true);
            setShowSync?.(false);
        }
    }, [runSync, syncAll, setShowSync]);

    return {
        syncAll,
        handleLiveSync
    };
}
