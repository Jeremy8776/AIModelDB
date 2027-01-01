/**
 * Modal Manager Component
 * 
 * Manages the rendering of all global modals for the application.
 * Centralizes modal declarations to keep the main component clean.
 */

import { useModal } from '../context/ModalContext';

import React, { lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MCPServer, Model, SELECTABLE_DOMAINS, Skill } from '../types';

const ADD_MODEL_DOMAINS = ['All', ...SELECTABLE_DOMAINS] as const;
import { Settings } from '../context/SettingsContext';
import { ModalState } from '../hooks/useModalState';
import { UIState } from '../hooks/useUIState';
import { ConsoleLogging } from '../hooks/useConsoleLogging';
import { ValidationState } from '../hooks/useValidationState';
import { ValidationSummary } from '../types/validation';
import type { ValidateDatabaseOptions, ValidateDatabaseResult } from '../hooks/useModelValidation';
import { filterModels, FilterOptions } from '../utils/filterLogic';
import { exportModels } from '../services/exportService';
import { approveFlaggedModels, denyFlaggedModels } from '../services/sync/flaggedModels';
import { cleanNsfwKeywords, flagByHand } from '../utils/nsfwOverride';
import { useAgentReviewPopup } from '../hooks/useAgentReviewPopup';

// Modals are loaded on demand so they stay out of the startup bundle.
const AddModelModal = lazy(() => import('./AddModelModal').then(m => ({ default: m.AddModelModal })));
const ImportModal = lazy(() => import('./ImportModal').then(m => ({ default: m.ImportModal })));
const SettingsModal = lazy(() => import('./SettingsModal').then(m => ({ default: m.SettingsModal })));
const FlaggedModelsModal = lazy(() => import('./FlaggedModelsModal').then(m => ({ default: m.FlaggedModelsModal })));
const AgentReviewModal = lazy(() => import('./AgentReviewModal').then(m => ({ default: m.AgentReviewModal })));
const TerminalConsole = lazy(() => import('./TerminalConsole').then(m => ({ default: m.TerminalConsole })));
const OnboardingWizard = lazy(() => import('./OnboardingWizard').then(m => ({ default: m.OnboardingWizard })));
const ModelEditor = lazy(() => import('./ModelEditor').then(m => ({ default: m.ModelEditor })));
const SimpleValidationModal = lazy(() => import('./SimpleValidationModal').then(m => ({ default: m.SimpleValidationModal })));
const ValidationResultsModal = lazy(() => import('./ValidationResultsModal').then(m => ({ default: m.ValidationResultsModal })));
const FlagReasonModal = lazy(() => import('./FlagReasonModal').then(m => ({ default: m.FlagReasonModal })));
const ExportModal = lazy(() => import('./ExportModal').then(m => ({ default: m.ExportModal })));
const KeyboardShortcutsModal = lazy(() => import('./KeyboardShortcutsModal').then(m => ({ default: m.KeyboardShortcutsModal })));

// Always-visible UI stays eager
import { ConfirmationToast } from './ConfirmationToast';
import { DialogBoundary } from './app/DialogBoundary';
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
    validateEntireDatabase: (options?: ValidateDatabaseOptions) => Promise<ValidateDatabaseResult>;
    isValidating: boolean;
    stopValidation: () => void;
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
    /** Merges imported MCP servers and skills into their own lists. */
    onImportEntities: (mcpServers: MCPServer[], skills: Skill[]) => void;
    /** Saves models, MCP servers and skills as one JSON file. */
    onExportDatabase: () => void;
    /** Syncs models, MCP servers and skills, from Settings and when the setup wizard is finished. */
    onSyncNow: () => void;
    /** Given while a sync runs that can be cancelled. */
    onCancelSync?: () => void;
    isSyncing: boolean;
    /** Full re-pull of every enabled source across models, MCP and skills. */
    onFullSync?: () => void;

    // Model Editor
    selectedModelForEdit: Model | null;
    showModelEditor: boolean;
    onCloseModelEditor: () => void;
    onSaveModelEdit: (model: Model) => void;

    // API State
    hasApiProvider: boolean;
    /** Sources that failed in the sync the toast reports on. */
    failedSources: number;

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
    isValidating,
    stopValidation,
    validationProgress,
    setValidationToast,
    flagModalOpen,
    setFlagModalOpen,
    modelToFlag,
    setModelToFlag,
    onAddModel,
    onImport,
    onImportEntities,
    onExportDatabase,
    onSyncNow,
    onCancelSync,
    isSyncing,
    onFullSync,
    selectedModelForEdit,
    showModelEditor,
    onCloseModelEditor,
    onSaveModelEdit,
    hasApiProvider,
    failedSources,
    showShortcutsModal,
    setShowShortcutsModal,
    handleViewValidationDetails
}: ModalManagerProps) {
    const modalState = useModal();
    const { t } = useTranslation();
    /** The Settings page another dialog sent the user to. */
    const [settingsTab, setSettingsTab] = useState<string>();

    // Agent edits and flags (MCP) have their own pop-up, which opens when one arrives.
    useAgentReviewPopup(() => modalState.setShowAgentReview(true));

    // Internal Handlers for Flagged Models
    const onApproveFlagged = (model: Model) => {
        setModels(prev => approveFlaggedModels(prev, [model]));
        modalState.setFlaggedModels(modalState.flaggedModels.filter((m: Model) => m.id !== model.id));
    };
    // Deny also removes a copy that is already stored, and keeps the model from coming back.
    const denyFlagged = (denied: Model[]) => {
        const { ignoredIds } = denyFlaggedModels(models, denied);
        saveSettings({ ignoredModels: Array.from(new Set([...(settings.ignoredModels || []), ...ignoredIds])) });
        setModels(prev => denyFlaggedModels(prev, denied).models);
    };
    const onDenyFlagged = (model: Model) => {
        denyFlagged([model]);
        modalState.setFlaggedModels(modalState.flaggedModels.filter((m: Model) => m.id !== model.id));
    };
    const onApproveAllFlagged = () => {
        setModels(prev => approveFlaggedModels(prev, modalState.flaggedModels));
        modalState.setFlaggedModels([]);
    };
    const onDenyAllFlagged = () => {
        denyFlagged(modalState.flaggedModels);
        modalState.setFlaggedModels([]);
    };
    const onEditFlagged = (model: Model) => {
        modalState.setFlaggedModels(modalState.flaggedModels.map((m: Model) => m.id === model.id ? model : m));
    };

    const confirmation = modalState.confirmationToast;
    // Close first, so an answer that opens the next question is not closed with this one.
    const answerConfirmation = (answer?: () => void) => {
        modalState.setConfirmationToast(null);
        answer?.();
    };
    const cancelConfirmation = () => answerConfirmation(confirmation?.onCancel);
    const closeSettings = () => {
        modalState.setShowSync(false);
        setSettingsTab(undefined);
    };
    const closeFlagReason = () => {
        setFlagModalOpen(false);
        setModelToFlag(null);
    };

    return (
        <>
            <DialogBoundary name="OnboardingWizard" onClose={() => modalState.setShowOnboarding(false)}>
                <OnboardingWizard
                    isOpen={modalState.showOnboarding && !isHostedBuild()}
                    onClose={() => modalState.setShowOnboarding(false)}
                    onComplete={() => {
                        modalState.setShowOnboarding(false);
                        onSyncNow();
                    }}
                    initialStep={modalState.onboardingStartStep}
                />
            </DialogBoundary>

            <DialogBoundary name="AddModelModal" onClose={() => modalState.setShowAddModel(false)}>
                <AddModelModal
                    isOpen={modalState.showAddModel}
                    onClose={() => modalState.setShowAddModel(false)}
                    onAddModel={onAddModel}
                    domains={ADD_MODEL_DOMAINS}
                    addConsoleLog={consoleLogging.addConsoleLog}
                />
            </DialogBoundary>

            <DialogBoundary name="ImportModal" onClose={() => modalState.setShowImport(false)}>
                <ImportModal
                    isOpen={modalState.showImport}
                    onClose={() => modalState.setShowImport(false)}
                    onImport={onImport}
                    onImportEntities={onImportEntities}
                    addConsoleLog={consoleLogging.addConsoleLog}
                />
            </DialogBoundary>

            <DialogBoundary name="SettingsModal" onClose={closeSettings}>
                <SettingsModal
                    isOpen={modalState.showSync}
                    onClose={closeSettings}
                    onSync={onSyncNow}
                    onCancelSync={onCancelSync}
                    isSyncing={isSyncing}
                    initialTab={settingsTab}
                    addConsoleLog={consoleLogging.addConsoleLog}
                    currentModels={models}
                    onRestore={(restored) => {
                        setModels(restored);
                        consoleLogging.addConsoleLog(`Restored ${restored.length} models from snapshot`);
                    }}
                />
            </DialogBoundary>

            <DialogBoundary name="FlaggedModelsModal" onClose={() => modalState.setShowFlaggedModal(false)}>
                <FlaggedModelsModal
                    flagged={modalState.flaggedModels}
                    isOpen={modalState.showFlaggedModal}
                    onApprove={onApproveFlagged}
                    onDeny={onDenyFlagged}
                    onApproveAll={onApproveAllFlagged}
                    onDenyAll={onDenyAllFlagged}
                    onEdit={onEditFlagged}
                    onClose={() => modalState.setShowFlaggedModal(false)}
                    addConsoleLog={consoleLogging.addConsoleLog}
                />
            </DialogBoundary>

            <DialogBoundary name="AgentReviewModal" onClose={() => modalState.setShowAgentReview(false)}>
                <AgentReviewModal
                    isOpen={modalState.showAgentReview}
                    onClose={() => modalState.setShowAgentReview(false)}
                />
            </DialogBoundary>

            <DialogBoundary name="ModelEditor" onClose={onCloseModelEditor}>
                <ModelEditor
                    model={selectedModelForEdit}
                    isOpen={showModelEditor}
                    onClose={onCloseModelEditor}
                    onSave={onSaveModelEdit}
                />
            </DialogBoundary>

            <DialogBoundary name="ExportModal" onClose={() => modalState.setShowExportModal(false)}>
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
                    onExportDatabase={onExportDatabase}
                    totalModels={models.length}
                    currentFilters={{
                        query: uiState.query,
                        ...uiState.filters,
                    }}
                    theme={theme}
                />
            </DialogBoundary>

            <DialogBoundary name="ValidationResultsModal" onClose={() => setShowComponentValidationResults(false)}>
                <ValidationResultsModal
                    isOpen={showComponentValidationResults}
                    onClose={() => setShowComponentValidationResults(false)}
                    summary={validationSummary}
                />
            </DialogBoundary>

            <DialogBoundary name="SimpleValidationModal" onClose={closeValidationModal}>
                <SimpleValidationModal
                    isOpen={showValidationModal}
                    onClose={closeValidationModal}
                    onFullSync={onFullSync}
                    onOpenApiConfig={() => {
                        closeValidationModal();
                        setSettingsTab('api-config');
                        modalState.setShowSync(true);
                    }}
                    onCancel={stopValidation}
                    isBusy={isValidating}
                    onValidateAll={async opts => {
                        // The run merges each batch into the records itself (applyValidation).
                        const result = await validateEntireDatabase({
                            ...opts,
                            apiConfig: settings.apiConfig,
                            preferredModelProvider: settings.preferredModelProvider
                        });
                        if (result.success && result.summary) {
                            setValidationToast({
                                completed: result.summary.modelsUpdated,
                                failed: result.summary.errors,
                                summary: result.summary
                            });
                        }
                        return result;
                    }}
                    models={models}
                    hasApiProvider={hasApiProvider}
                />
            </DialogBoundary>

            {consoleLogging.showConsole && (
                <DialogBoundary name="TerminalConsole" onClose={() => consoleLogging.setShowConsole(false)}>
                    <TerminalConsole
                        logs={consoleLogging.consoleLogs}
                        onClose={() => consoleLogging.setShowConsole(false)}
                        onClear={consoleLogging.clearConsoleLogs}
                    />
                </DialogBoundary>
            )}

            <ToastContainer
                importToast={modalState.importToast}
                failedSources={failedSources}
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

            <DialogBoundary name="ConfirmationToast" onClose={cancelConfirmation}>
                <ConfirmationToast
                    isOpen={!!modalState.confirmationToast}
                    title={confirmation?.title || ''}
                    message={confirmation?.message}
                    type={confirmation?.type}
                    confirmText={confirmation?.confirmText}
                    cancelText={confirmation?.cancelText}
                    alternative={confirmation?.alternative && {
                        text: confirmation.alternative.text,
                        onConfirm: () => answerConfirmation(confirmation.alternative?.onConfirm),
                    }}
                    onConfirm={() => answerConfirmation(confirmation?.onConfirm)}
                    onCancel={cancelConfirmation}
                />
            </DialogBoundary>

            <DialogBoundary name="FlagReasonModal" onClose={closeFlagReason}>
                <FlagReasonModal
                    isOpen={flagModalOpen}
                    onClose={closeFlagReason}
                    modelName={modelToFlag?.name || ''}
                    onConfirm={(reason) => {
                        if (modelToFlag) {
                            setModels(prev => prev.map(m => m.id === modelToFlag.id ? flagByHand(m) : m));
                            const keyword = reason.trim().toLowerCase();
                            consoleLogging.addConsoleLog(`Flagged model: ${modelToFlag.name}${keyword ? `. Keyword: ${keyword}` : ''}`);

                            // An optional keyword also joins the custom blocklist in settings.
                            const currentKeywords = cleanNsfwKeywords(settings.customNSFWKeywords);
                            if (keyword && !currentKeywords.includes(keyword)) {
                                saveSettings({ customNSFWKeywords: [...currentKeywords, keyword] });
                                consoleLogging.addConsoleLog(`Added "${keyword}" to custom blocklist`);
                            }
                        }
                        closeFlagReason();
                    }}
                />
            </DialogBoundary>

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
                            className={`text-[10px] px-2 py-0.5 rounded transition-colors ${theme === 'dark' ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-600 text-white hover:bg-red-700'}`}
                            onClick={stopValidation}
                        >
                            {t('simpleValidation.cancel')}
                        </button>
                    </div>
                </div>
            )}

            <DialogBoundary name="KeyboardShortcutsModal" onClose={() => setShowShortcutsModal(false)}>
                <KeyboardShortcutsModal
                    isOpen={showShortcutsModal}
                    onClose={() => setShowShortcutsModal(false)}
                />
            </DialogBoundary>

            {settings.showConsoleButton && (
                <ConsoleButton
                    showConsole={consoleLogging.showConsole}
                    onShowConsole={() => consoleLogging.setShowConsole(true)}
                    theme={theme}
                />
            )}
        </>
    );
}
