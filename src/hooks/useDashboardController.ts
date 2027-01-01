import { useState, useRef, useEffect, useCallback, useDeferredValue, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Model } from "../types";
import { useTheme } from "../context/ThemeContext";
import { LATEST_CONFIG_VERSION, useSettings } from "../context/SettingsContext";
import { useUpdate } from "../context/UpdateContext";
import { useModels, isModelIncomplete } from "./useModels";
import { useModelFiltering } from "./useModelFiltering";
import { useListSort } from "./useListSort";
import type { KeepNew } from "./useWhatIsNew";
import { MODEL_SORT_KEYS } from "../utils/filterLogic";
import { useLazyLoad } from "./useLazyLoad";
import { ValidationSummary } from "../types/validation";
import type { ValidateDatabaseOptions } from "./useModelValidation";
import { usableProviderKeys } from "../services/api/providers";
import { useSyncOperations } from "./useSyncOperations";
import { useNSFWScan } from "./useNSFWScan";
import { useModelSelection } from "./useModelSelection";
import { useUIState } from "./useUIState";
import { useSyncState } from "./useSyncState";
import { useValidationState } from "./useValidationState";
import { useModal } from "../context/ModalContext";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import { useWindowEvents } from "./useWindowEvents";
import { useConsoleLogging } from "./useConsoleLogging";
import { useOnlineStatus } from "./useOnlineStatus";
import { useSyncHistory } from "./useSyncHistory";
import { useBackup } from "./useBackup";
import { useImportToastSetting, usePageSizeSetting } from "./useDisplaySettings";
import { useDashboardToggles } from "./useDashboardToggles";
import { useMergeToast } from "./useMergeToast";

/**
 * Main controller hook for the AI Model Database dashboard.
 * Extracts all business logic and state management from AIModelDB.tsx
 * to create a clean separation of concerns.
 *
 * @param modelsVisible False while another tab is open.
 * @param keep The "What is new" view: leaves the new records while it is open.
 */
export function useDashboardController(modelsVisible = true, keep?: KeepNew) {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const { settings, saveSettings } = useSettings();
    const updateState = useUpdate();

    // UI state for update progress
    const [showUpdateProgress, setShowUpdateProgress] = useState(false);
    const [showShortcutsModal, setShowShortcutsModal] = useState(false);

    // Show update progress when any update activity happens
    useEffect(() => {
        if (updateState.updateAvailable || updateState.downloadProgress !== null || updateState.updateDownloaded || updateState.error) {
            setShowUpdateProgress(true);
        }
    }, [updateState.updateAvailable, updateState.downloadProgress, updateState.updateDownloaded, updateState.error]);

    // Custom hooks for state management
    const uiState = useUIState();
    const syncState = useSyncState();
    const validationState = useValidationState();

    const [validationSummary, setValidationSummary] = useState<ValidationSummary | null>(null);
    const [showComponentValidationResults, setShowComponentValidationResults] = useState(false);

    const handleViewValidationDetails = useCallback(() => {
        if (validationState.validationToast?.summary) {
            setValidationSummary(validationState.validationToast.summary);
            setShowComponentValidationResults(true);
        }
    }, [validationState.validationToast]);

    const modal = useModal();
    const setImportToast = useImportToastSetting(modal.setImportToast);
    const modalState = useMemo(() => ({ ...modal, setImportToast }), [modal, setImportToast]);
    const consoleLogging = useConsoleLogging();
    const isOnline = useOnlineStatus();
    const syncHistory = useSyncHistory();
    const backUp = useBackup(syncHistory.saveSnapshot);
    usePageSizeSetting(uiState.setPageSize);

    // True when some AI provider can be called (a key, or a local Ollama).
    const hasApiProvider = usableProviderKeys(settings?.apiConfig).length > 0;
    const searchRef = useRef<HTMLInputElement | null>(null);
    const [flagModalOpen, setFlagModalOpen] = useState(false);
    const [modelToFlag, setModelToFlag] = useState<Model | null>(null);
    // One-shot ref to prevent config version check from repeatedly triggering onboarding
    const hasTriggeredConfigOnboarding = useRef(false);

    // Model management from useModels hook
    const modelsHook = useModels();
    const {
        models,
        setModels,
        lastMergeStats,
        addModel,
        importModels,
        mergeInModels,
        validateModels,
        setApiConfig,
        isValidating,
        stopValidation,
        selectedModelForEdit,
        showModelEditor,
        openModelEditor,
        closeModelEditor,
        saveModelEdit,
        showValidationModal,
        closeValidationModal,
        validateEntireDatabase: runDatabaseValidation,
        isLoading,
        isSaving,
        saveError,
        loadError,
        startWith,
        loadingProgress,
        validationProgress,
        setLastMergeStats,
        lastSync: persistedLastSync,
        setLastSync: setPersistedLastSync
    } = modelsHook;

    // Filtering and pagination
    // The box shows every key at once; the lists follow when there is time. All tabs use this text.
    const searchQuery = useDeferredValue(uiState.query.trim());
    const modelSort = useListSort('models', MODEL_SORT_KEYS, { key: 'release_date', direction: 'desc' }, searchQuery);
    const filteringResult = useModelFiltering(models, {
        ...uiState.filters,
        query: searchQuery,
        sortKey: modelSort.sortKey,
        sortDirection: modelSort.sortDirection,
        pageSize: uiState.pageSize,
    }, modelsVisible, keep);

    const { matched: modelsMatched, unknownCount, filtered, total, page, setPage, totalPages, pageItems } = filteringResult;

    // Lazy loading for "All" mode
    const lazyLoadResult = useLazyLoad({
        items: pageItems,
        initialCount: 50,
        incrementCount: 25,
        enabled: uiState.pageSize === null,
    });

    const { visibleItems, hasMore, displayCount, totalCount, sentinelRef } = lazyLoadResult;

    // Sync operations hook
    const { syncAll, handleLiveSync } = useSyncOperations({
        models,
        settings,
        callbacks: {
            setIsSyncing: syncState.setIsSyncing,
            setSyncProgress: syncState.setSyncProgress,
            setSyncSummary: syncState.setSyncSummary,
            addConsoleLog: consoleLogging.addConsoleLog,
            setModels,
            mergeInModels,
            setLastMergeStats,
            // Keep the on-screen value and the saved one together. The saved one used to be left
            // untouched, so every launch said "Not synced yet".
            setLastSync: (timestamp: string) => {
                syncState.setLastSync(timestamp);
                setPersistedLastSync(timestamp);
            },
            setPage,
            setFlaggedModels: modalState.setFlaggedModels,
            setShowFlaggedModal: modalState.setShowFlaggedModal,
            saveSnapshot: syncHistory.saveSnapshot,
            setShowSync: modalState.setShowSync
        }
    });

    // The AI fills fields across the whole database, so the state before it can be restored.
    const validateEntireDatabase = (options?: ValidateDatabaseOptions) => runDatabaseValidation({
        ...options,
        beforeFirstChange: (current, signal) => backUp(
            current,
            t('validation.snapshotDescription', { defaultValue: 'Before AI validation' }),
            signal
        ),
    });

    // Model selection hook
    const selectionHook = useModelSelection({
        models,
        pageItems,
        setModels,
        setUndoToast: modalState.setUndoToast,
        addConsoleLog: consoleLogging.addConsoleLog,
        settings,
        saveSettings
    });

    const {
        selectedIds,
        handleSelect,
        handleSelectAll,
        handleUndoableDelete,
        handleBulkDelete,
        handleBulkExport,
        clearSelection,
        selectedCount
    } = selectionHook;

    // NSFW scanning
    useNSFWScan({
        models,
        isLoading,
        customNSFWKeywords: settings.customNSFWKeywords || [],
        setModels,
        addConsoleLog: consoleLogging.addConsoleLog,
    });

    const noteImport = useMergeToast({
        lastMergeStats,
        syncSummary: syncState.syncSummary,
        setSyncSummary: syncState.setSyncSummary,
        setImportToast: modalState.setImportToast,
        addConsoleLog: consoleLogging.addConsoleLog,
    });

    // Wrapper for import to handle UI state
    const handleImportWrapper = useCallback((importedModels: Model[]) => {
        noteImport(importedModels.length);
        importModels(importedModels); // the merge brings up the toast
        modalState.setShowImport(false);
    }, [importModels, modalState, noteImport]);

    /**
     * Syncs models - shows wizard if DB is empty, otherwise just syncs
     */
    const handleSyncWithApiCheck = useCallback(async () => {
        if (models.length === 0) {
            modalState.setShowOnboarding(true);
        } else {
            await syncAll(true);
        }
    }, [models.length, modalState, syncAll]);

    // Keyboard shortcuts
    useKeyboardShortcuts(searchRef, () => syncAll(true), {
        onShowShortcuts: () => setShowShortcutsModal(true),
        onOpenSettings: () => modalState.setShowSync(true)
    });

    // Window events
    useWindowEvents({
        onEditModel: openModelEditor,
        onShowConfirmation: modalState.setConfirmationToast,
        onOpenSync: () => modalState.setShowSync(true)
    });

    // Update API config and log incomplete models
    const { addConsoleLog } = consoleLogging;
    useEffect(() => {
        if (settings?.apiConfig && hasApiProvider) {
            setApiConfig(settings.apiConfig);
            const incompleteModels = models.filter(isModelIncomplete);
            if (incompleteModels.length > 0) {
                addConsoleLog(`Found ${incompleteModels.length} models with incomplete data.`);
            }
        }
    }, [settings?.apiConfig, hasApiProvider, models, setApiConfig, addConsoleLog]);

    // A failed save means edits exist only in memory: tell the user instead of logging quietly.
    const { setConfirmationToast } = modalState;
    useEffect(() => {
        if (!saveError) return;
        addConsoleLog(`Could not save the database: ${saveError}`);
        setConfirmationToast({
            title: t('app.saveFailedTitle', 'Changes could not be saved'),
            message: t('app.saveFailedDesc', 'Your latest changes are only in memory. Export your data to keep a copy, then restart the app.'),
            type: 'error',
            onConfirm: () => setConfirmationToast(null),
        });
    }, [saveError, addConsoleLog, setConfirmationToast, t]);

    // Auto-hide import toast
    const { importToast, setShowOnboarding, setOnboardingStartStep } = modalState;
    useEffect(() => {
        if (!importToast) return;
        const timer = window.setTimeout(() => setImportToast(null), 6000);
        return () => window.clearTimeout(timer);
    }, [importToast, setImportToast]);

    // Auto-hide validation toast
    const { validationToast, setValidationToast } = validationState;
    useEffect(() => {
        if (!validationToast) return;
        const timer = window.setTimeout(() => setValidationToast(null), 6000);
        return () => window.clearTimeout(timer);
    }, [validationToast, setValidationToast]);

    // Check config version and trigger onboarding update if needed (ONE-SHOT)
    const configVersion = settings?.configVersion;
    useEffect(() => {
        if (hasTriggeredConfigOnboarding.current) return;

        if (typeof configVersion === 'number' && configVersion < LATEST_CONFIG_VERSION && models.length > 0) {
            hasTriggeredConfigOnboarding.current = true;
            addConsoleLog("Detected old configuration version. Launching setup wizard for new features.");
            setOnboardingStartStep(2);
            setShowOnboarding(true);
        }
    }, [configVersion, models.length, addConsoleLog, setOnboardingStartStep, setShowOnboarding]);

    // Toggle handlers for models using extracted hook
    const {
        handleToggleFavorite,
        handleToggleNSFWFlag,
        handleToggleImageNSFW
    } = useDashboardToggles({
        setModels,
        consoleLogging,
        setModelToFlag,
        setFlagModalOpen
    });

    // Computed values
    const bgRoot = theme === "dark" ? "bg-black text-zinc-100" : "bg-white text-black";

    return {
        // Translation
        t,

        // Theme
        theme,
        bgRoot,

        // Settings
        settings,
        saveSettings,

        // Update state
        updateState,
        showUpdateProgress,
        setShowUpdateProgress,

        // Shortcuts modal
        showShortcutsModal,
        setShowShortcutsModal,

        // UI state
        uiState,

        // Sync state
        syncState,
        persistedLastSync,

        // Validation state
        validationState,
        validationSummary,
        setValidationSummary,
        showComponentValidationResults,
        setShowComponentValidationResults,
        handleViewValidationDetails,

        // Modal state
        modalState,

        // Console
        consoleLogging,

        // Online status
        isOnline,

        // Sync history
        syncHistory,

        // API provider status
        hasApiProvider,

        // Search ref
        searchRef,

        // Flag modal state
        flagModalOpen,
        setFlagModalOpen,
        modelToFlag,
        setModelToFlag,

        // Models hook results
        models,
        setModels,
        lastMergeStats,
        addModel,
        importModels: handleImportWrapper,
        mergeInModels,
        validateModels,
        setApiConfig,
        isValidating,
        stopValidation,
        selectedModelForEdit,
        showModelEditor,
        openModelEditor,
        closeModelEditor,
        saveModelEdit,
        showValidationModal,
        closeValidationModal,
        validateEntireDatabase,
        isLoading,
        isSaving,
        loadError,
        startWith,
        loadingProgress,
        validationProgress,

        // Filtering results
        searchQuery,
        modelSort,
        /** Every model that the search finds, before the sidebar filters. */
        modelsMatched,
        unknownCount,
        filtered,
        total,
        page,
        setPage,
        totalPages,
        pageItems,

        // Lazy load results
        visibleItems,
        hasMore,
        displayCount,
        totalCount,
        sentinelRef,

        // Sync operations
        syncAll,
        handleLiveSync,
        handleSyncWithApiCheck,

        // Selection
        selectedIds,
        handleSelect,
        handleSelectAll,
        handleUndoableDelete,
        handleBulkDelete,
        handleBulkExport,
        clearSelection,
        selectedCount,

        // Toggle handlers
        handleToggleFavorite,
        handleToggleNSFWFlag,
        handleToggleImageNSFW,
    };
}

export type DashboardController = ReturnType<typeof useDashboardController>;
