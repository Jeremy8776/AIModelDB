/**
 * Modal Manager Component
 * 
 * Manages the rendering of all global modals for the application.
 * Centralizes modal declarations to keep the main component clean.
 */

import { useModal } from '../context/ModalContext';

import React, { lazy, Suspense, useMemo } from 'react';
import { Model, SELECTABLE_DOMAINS } from '../types';

const ADD_MODEL_DOMAINS = ['All', ...SELECTABLE_DOMAINS] as const;
import { Settings } from '../context/SettingsContext';
import { ModalState } from '../hooks/useModalState';
import { UIState } from '../hooks/useUIState';
import { ConsoleLogging } from '../hooks/useConsoleLogging';
import { ValidationState } from '../hooks/useValidationState';
import { ValidationSummary, ValidationJob } from '../types/validation';
import { filterModels, FilterOptions } from '../utils/filterLogic';
import { exportModels } from '../services/exportService';
import { dedupe } from '../utils/mergeLogic';
import { resolveFlag, useReviewState } from '../services/mcp/agentReviewStore';

// Modals are loaded on demand so they stay out of the startup bundle.
const AddModelModal = lazy(() => import('./AddModelModal').then(m => ({ default: m.AddModelModal })));
const ImportModal = lazy(() => import('./ImportModal').then(m => ({ default: m.ImportModal })));
const SettingsModal = lazy(() => import('./SettingsModal').then(m => ({ default: m.SettingsModal })));
const FlaggedModelsModal = lazy(() => import('./FlaggedModelsModal').then(m => ({ default: m.FlaggedModelsModal })));
const TerminalConsole = lazy(() => import('./TerminalConsole').then(m => ({ default: m.TerminalConsole })));
const OnboardingWizard = lazy(() => import('./OnboardingWizard').then(m => ({ default: m.OnboardingWizard })));
const ValidationProgress = lazy(() => import('./ValidationProgress').then(m => ({ default: m.ValidationProgress })));
const ModelEditor = lazy(() => import('./ModelEditor').then(m => ({ default: m.ModelEditor })));
const SimpleValidationModal = lazy(() => import('./SimpleValidationModal').then(m => ({ default: m.SimpleValidationModal })));
const ValidationResultsModal = lazy(() => import('./ValidationResultsModal').then(m => ({ default: m.ValidationResultsModal })));
const FlagReasonModal = lazy(() => import('./FlagReasonModal').then(m => ({ default: m.FlagReasonModal })));
const ExportModal = lazy(() => import('./ExportModal').then(m => ({ default: m.ExportModal })));
const KeyboardShortcutsModal = lazy(() => import('./KeyboardShortcutsModal').then(m => ({ default: m.KeyboardShortcutsModal })));

// Always-visible UI stays eager
import { ConfirmationToast } from './ConfirmationToast';
import { ToastContainer } from './toasts/ToastContainer';
import { UndoToast } from './toasts/UndoToast';
import { ConsoleButton } from './console/ConsoleButton';
import { isHostedBuild } from '../utils/hosted';

interface ModalManagerProps {
    // Global State
    models: Model[];
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    theme: 'dark' | 'light';
    settings: Settings;
    saveSettings: (settings: Partial<Settings>) => void;

    // Hooks state
    uiState: UIState;
    consoleLogging: ConsoleLogging;
    validationState: ValidationState;

    // Validation specifics
    validationSummary: ValidationSummary | null;
    setValidationSummary: (summary: ValidationSummary | null) => void;
    showComponentValidationResults: boolean;
    setShowComponentValidationResults: (show: boolean) => void;
    showValidationModal: boolean;
    closeValidationModal: () => void;
    validateEntireDatabase: (options?: { batchSize?: number; pauseMs?: number; maxBatches?: number; apiConfig?: any; preferredModelProvider?: string | null; modelsOverride?: Model[] }) => Promise<{ success: boolean; updatedModels?: Model[]; error?: string; summary?: ValidationSummary }>;
    validationJobs: ValidationJob[];
    isValidating: boolean;
    stopValidation: () => void;
    clearFinishedValidationJobs: () => void;
    pauseValidation: () => void;
    resumeValidation: () => void;
    validationProgress: { current: number; total: number } | null;
    setValidationToast: (toast: { completed: number; failed: number; summary?: ValidationSummary } | null) => void;

    // Flagging Logic (Custom local state in main app)
    flagModalOpen: boolean;
    setFlagModalOpen: (open: boolean) => void;
    modelToFlag: Model | null;
    setModelToFlag: (model: Model | null) => void;

    // Handlers
    onAddModel: (model: Model) => void;
    onImport: (models: Model[]) => void;
    onLiveSync: (options: any) => Promise<void>;
    syncAll: (showSpinner?: boolean, options?: { fullRefresh?: boolean }) => Promise<void>;
    /** Full re-pull of every enabled source across models, MCP and skills. */
    onFullSync?: () => void;

    // Model Editor
    selectedModelForEdit: Model | null;
    showModelEditor: boolean;
    onCloseModelEditor: () => void;
    onSaveModelEdit: (model: Model) => void;

    // API State
    hasApiProvider: boolean;

    // Shortcuts
    showShortcutsModal: boolean;
    setShowShortcutsModal: (show: boolean) => void;

    // Callbacks
    handleViewValidationDetails: () => void;
}

export function ModalManager({
    models,
    setModels,
    theme,
    settings,
    saveSettings,
    uiState,
    consoleLogging,
    validationState,
    validationSummary,
    showComponentValidationResults,
    setShowComponentValidationResults,
    showValidationModal,
    closeValidationModal,
    validateEntireDatabase,
    validationJobs,
    isValidating,
    stopValidation,
    clearFinishedValidationJobs,
    pauseValidation,
    resumeValidation,
    validationProgress,
    setValidationToast,
    flagModalOpen,
    setFlagModalOpen,
    modelToFlag,
    setModelToFlag,
    onAddModel,
    onImport,
    onLiveSync,
    syncAll,
    onFullSync,
    selectedModelForEdit,
    showModelEditor,
    onCloseModelEditor,
    onSaveModelEdit,
    hasApiProvider,
    showShortcutsModal,
    setShowShortcutsModal,
    handleViewValidationDetails
}: ModalManagerProps) {
    const modalState = useModal();

    // Models an agent flagged over MCP join the sync's flagged list. Approve keeps
    // the model (clears the flag); Deny removes it from the database.
    const review = useReviewState();
    const agentFlagged = useMemo(() => review.pending
        .filter(change => change.type === 'flag' && change.kind === 'model')
        .flatMap(change => {
            const model = models.find(m => m.id === change.recordId);
            return model ? [{ ...model, agentFlag: { reviewId: change.id, reason: change.reason ?? '', evidence_url: change.evidence_url, client: change.client } }] : [];
        }), [review.pending, models]);
    const flaggedList = useMemo(() => [...modalState.flaggedModels, ...agentFlagged], [modalState.flaggedModels, agentFlagged]);
    const answerAgentFlag = (model: Model, keep: boolean) => {
        if (!model.agentFlag) return;
        resolveFlag(model.agentFlag.reviewId, keep).catch((error: unknown) =>
            consoleLogging.addConsoleLog(`Agent flag on ${model.name}: ${error instanceof Error ? error.message : String(error)}`));
    };

    // Internal Handlers for Flagged Models
    const onApproveFlagged = (model: Model) => {
        if (model.agentFlag) { answerAgentFlag(model, true); return; }
        setModels((prev: Model[]) => dedupe([...prev, model]));
        modalState.setFlaggedModels(modalState.flaggedModels.filter((m: Model) => m.id !== model.id));
    };
    const onDenyFlagged = (model: Model) => {
        if (model.agentFlag) { answerAgentFlag(model, false); return; }
        modalState.setFlaggedModels(modalState.flaggedModels.filter((m: Model) => m.id !== model.id));
    };
    const onApproveAllFlagged = () => {
        agentFlagged.forEach(model => answerAgentFlag(model, true));
        setModels((prev: Model[]) => dedupe([...prev, ...modalState.flaggedModels]));
        modalState.setFlaggedModels([]);
    };
    const onDenyAllFlagged = () => {
        agentFlagged.forEach(model => answerAgentFlag(model, false));
        modalState.setFlaggedModels([]);
    };
    const onEditFlagged = (model: Model) => {
        if (model.agentFlag) {
            const { agentFlag: _flag, ...edited } = model;
            setModels((prev: Model[]) => prev.map(m => (m.id === edited.id ? edited : m)));
            return;
        }
        modalState.setFlaggedModels(modalState.flaggedModels.map((m: Model) => m.id === model.id ? model : m));
    };

    return (
        <Suspense fallback={null}>
            <OnboardingWizard
                isOpen={modalState.showOnboarding && !isHostedBuild()}
                onClose={() => modalState.setShowOnboarding(false)}
                onComplete={() => {
                    modalState.setShowOnboarding(false);
                    syncAll(true);
                }}
                initialStep={modalState.onboardingStartStep}
            />

            <AddModelModal
                isOpen={modalState.showAddModel}
                onClose={() => modalState.setShowAddModel(false)}
                onAddModel={onAddModel}
                domains={ADD_MODEL_DOMAINS}
                addConsoleLog={consoleLogging.addConsoleLog}
            />

            <ImportModal
                isOpen={modalState.showImport}
                onClose={() => modalState.setShowImport(false)}
                onImport={onImport}
                addConsoleLog={consoleLogging.addConsoleLog}
            />

            <SettingsModal
                isOpen={modalState.showSync}
                onClose={() => modalState.setShowSync(false)}
                onSync={onLiveSync}
                addConsoleLog={consoleLogging.addConsoleLog}
                currentModels={models}
                onRestore={(restored) => {
                    setModels(restored);
                    consoleLogging.addConsoleLog(`Restored ${restored.length} models from snapshot`);
                }}
            />

            <FlaggedModelsModal
                flagged={flaggedList}
                isOpen={modalState.showFlaggedModal}
                onApprove={onApproveFlagged}
                onDeny={onDenyFlagged}
                onApproveAll={onApproveAllFlagged}
                onDenyAll={onDenyAllFlagged}
                onEdit={onEditFlagged}
                onClose={() => modalState.setShowFlaggedModal(false)}
                addConsoleLog={consoleLogging.addConsoleLog}
            />

            <ModelEditor
                model={selectedModelForEdit}
                isOpen={showModelEditor}
                onClose={onCloseModelEditor}
                onSave={onSaveModelEdit}
            />

            <ExportModal
                isOpen={modalState.showExportModal}
                onClose={() => modalState.setShowExportModal(false)}
                onExport={(format, scope, customCriteria) => {
                    if (scope === 'custom' && customCriteria) {
                        const fullCriteria: FilterOptions = {
                            query: '',
                            domainPick: 'All',
                            sortKey: 'recent',
                            sortDirection: 'asc',
                            minDownloads: 0,
                            pageSize: null,
                            ...customCriteria
                        };

                        const customFiltered = filterModels(models, fullCriteria);
                        exportModels({ format, models: customFiltered });
                        consoleLogging.addConsoleLog(`Exported ${customFiltered.length} models (Custom Filter).`);
                    } else {
                        exportModels({ format, models: models });
                        consoleLogging.addConsoleLog(`Exported ${models.length} models (Entire DB).`);
                    }
                }}
                totalModels={models.length}
                currentFilters={{
                    domainPick: uiState.domainPick,
                    favoritesOnly: uiState.favoritesOnly,
                    minDownloads: uiState.minDownloads,
                    licenseTypes: uiState.licenseTypes,
                    commercialAllowed: uiState.commercialAllowed,
                    includeTags: uiState.includeTags,
                    excludeTags: uiState.excludeTags
                }}
                theme={theme}
            />

            <ValidationResultsModal
                isOpen={showComponentValidationResults}
                onClose={() => setShowComponentValidationResults(false)}
                summary={validationSummary}
            />

            <SimpleValidationModal
                isOpen={showValidationModal}
                onClose={closeValidationModal}
                onFullSync={onFullSync}
                onValidateAll={async (opts?: any) => {
                    const result = await validateEntireDatabase({
                        batchSize: opts?.batchSize ?? 50,
                        pauseMs: opts?.pauseMs ?? 60000,
                        maxBatches: opts?.maxBatches ?? 0,
                        apiConfig: settings.apiConfig,
                        preferredModelProvider: settings.preferredModelProvider,
                        modelsOverride: opts?.modelsOverride
                    });
                    if (result.success && result.updatedModels) {
                        // Merge validated models with existing, preserving user flags
                        setModels(prev => {
                            const validatedMap = new Map(result.updatedModels!.map((m: Model) => [m.id, m]));
                            return prev.map(existing => {
                                const validated = validatedMap.get(existing.id);
                                if (validated) {
                                    // Merge: use validated data but PRESERVE user flags from existing
                                    return {
                                        ...validated,
                                        isFavorite: existing.isFavorite,
                                        isNSFWFlagged: existing.isNSFWFlagged,
                                        flaggedImageUrls: existing.flaggedImageUrls
                                    } as Model;
                                }
                                return existing;
                            });
                        });
                        if (result.summary) {
                            setValidationToast({
                                completed: result.summary.modelsUpdated,
                                failed: result.summary.errors,
                                summary: result.summary
                            });
                        }
                    }
                    return result;
                }}
                models={models}
                hasApiProvider={hasApiProvider}
            />

            {consoleLogging.showConsole && (
                <TerminalConsole
                    logs={consoleLogging.consoleLogs}
                    onClose={() => consoleLogging.setShowConsole(false)}
                    onClear={consoleLogging.clearConsoleLogs}
                />
            )}

            <ToastContainer
                importToast={modalState.importToast}
                onDismissImport={() => modalState.setImportToast(null)}
                validationToast={validationState.validationToast}
                onDismissValidation={() => setValidationToast(null)}
                onViewDetailsValidation={handleViewValidationDetails}
                theme={theme}
            />

            <UndoToast
                data={modalState.undoToast}
                onClose={() => modalState.setUndoToast(null)}
            />

            <ConfirmationToast
                isOpen={!!modalState.confirmationToast}
                title={modalState.confirmationToast?.title || ''}
                message={modalState.confirmationToast?.message}
                type={modalState.confirmationToast?.type}
                confirmText={modalState.confirmationToast?.confirmText}
                cancelText={modalState.confirmationToast?.cancelText}
                onConfirm={() => {
                    modalState.confirmationToast?.onConfirm();
                    modalState.setConfirmationToast(null);
                }}
                onCancel={() => {
                    if (modalState.confirmationToast?.onCancel) {
                        modalState.confirmationToast.onCancel();
                    } else {
                        modalState.setConfirmationToast(null);
                    }
                }}
            />

            <FlagReasonModal
                isOpen={flagModalOpen}
                onClose={() => {
                    setFlagModalOpen(false);
                    setModelToFlag(null);
                }}
                modelName={modelToFlag?.name || ''}
                onConfirm={(reason) => {
                    if (modelToFlag) {
                        setModels(prev => prev.map(m => m.id === modelToFlag.id ? { ...m, isNSFWFlagged: true } : m));
                        consoleLogging.addConsoleLog(`Flagged model: ${modelToFlag.name}. Reason: ${reason}`);

                        if (reason.trim()) {
                            const keyword = reason.trim().toLowerCase();
                            console.log(`[User Feedback] NSFW Flag Reason for ${modelToFlag.name}: ${reason}`);

                            // Add to custom blocklist in settings
                            const currentKeywords = settings.customNSFWKeywords || [];
                            if (!currentKeywords.includes(keyword)) {
                                // Save to settings
                                saveSettings({
                                    customNSFWKeywords: [...currentKeywords, keyword]
                                });
                                consoleLogging.addConsoleLog(`Added "${keyword}" to custom blocklist`);
                            }
                        }
                    }
                    setFlagModalOpen(false);
                    setModelToFlag(null);
                }}
            />

            {(isValidating || validationJobs.length > 0) && (
                <ValidationProgress
                    jobs={validationJobs}
                    onClear={clearFinishedValidationJobs}
                    onPause={pauseValidation}
                    onResume={resumeValidation}
                    onCancelAll={stopValidation}
                    isPaused={validationState.validationPaused}
                />
            )}

            {validationProgress && (
                <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-40 rounded-lg border px-3 py-2 shadow-lg ${theme === 'dark' ? 'border-zinc-800 bg-black text-zinc-100' : 'border-zinc-200 bg-white text-zinc-900'}`}>
                    <div className="flex items-center gap-2">
                        <div className="w-48 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                            <div className="h-full bg-violet-500 transition-all" style={{ width: `${(validationProgress.current / validationProgress.total) * 100}%` }} />
                        </div>
                        <span className="text-[11px] opacity-70 whitespace-nowrap">{validationProgress.current}/{validationProgress.total}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-end gap-1">
                        <button
                            className={`text-[10px] px-2 py-0.5 rounded transition-colors ${theme === 'dark' ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'}`}
                            onClick={() => window.dispatchEvent(new CustomEvent('open-validation-progress'))}
                            title="Show validation details"
                        >
                            Details
                        </button>
                        <button
                            className={`text-[10px] px-2 py-0.5 rounded transition-colors ${theme === 'dark' ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-600 text-white hover:bg-red-700'}`}
                            onClick={stopValidation}
                            title="Cancel all validation jobs"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            <KeyboardShortcutsModal
                isOpen={showShortcutsModal}
                onClose={() => setShowShortcutsModal(false)}
            />

            {settings.showConsoleButton && (
                <ConsoleButton
                    showConsole={consoleLogging.showConsole}
                    onShowConsole={() => consoleLogging.setShowConsole(true)}
                    theme={theme}
                />
            )}
        </Suspense>
    );
}
