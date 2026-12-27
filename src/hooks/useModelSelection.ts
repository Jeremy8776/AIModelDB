import { useState, useCallback } from 'react';
import { Model } from '../types';
import { mergeRecords } from '../utils/mergeLogic';
import { insertById } from '../utils/recordEdits';
import { exportModels } from '../services/exportService';
import { Settings } from '../context/SettingsContext';
import { useTranslation } from 'react-i18next';
import { showConfirmation } from '../utils/confirmation';
import { useIgnoreList } from './useIgnoreList';

interface UseSelectionOptions {
    models: Model[];
    pageItems: Model[];
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    setUndoToast: (toast: { message: string; onUndo: () => void; duration: number } | null) => void;
    addConsoleLog: (msg: string) => void;
    settings: Settings;
    saveSettings: (settings: Partial<Settings>) => void;
}

/**
 * Hook for managing model selection and bulk operations
 * Handles select/deselect, bulk delete with undo, and bulk export
 */
export function useModelSelection({
    models,
    pageItems,
    setModels,
    setUndoToast,
    addConsoleLog,
    settings,
    saveSettings
}: UseSelectionOptions) {
    const { t } = useTranslation();
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const { ignore, restore } = useIgnoreList('ignoredModels', { settings, saveSettings });

    /**
     * Handle single model selection
     */
    const handleSelect = useCallback((model: Model, selected: boolean) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (selected) next.add(model.id);
            else next.delete(model.id);
            return next;
        });
    }, []);

    /**
     * Handle select all / deselect all for current page
     */
    const handleSelectAll = useCallback((selected: boolean) => {
        if (selected) {
            setSelectedIds(new Set(pageItems.map(m => m.id)));
        } else {
            setSelectedIds(new Set());
        }
    }, [pageItems]);

    /**
     * Delete models with undo capability
     */
    const handleUndoableDelete = useCallback((modelsToDelete: Model[]) => {
        const idsToDelete = new Set(modelsToDelete.map(m => m.id));

        // Keep the next sync from bringing them back
        ignore(modelsToDelete);

        // Remove from UI
        setModels(prev => prev.filter(m => !idsToDelete.has(m.id)));

        // Clear selection for deleted items
        setSelectedIds(prev => {
            const next = new Set(prev);
            for (const id of idsToDelete) next.delete(id);
            return next;
        });

        // Show Undo Toast
        const count = modelsToDelete.length;
        setUndoToast({
            message: t('toast.deletedModels', { defaultValue: 'Deleted {{count}} models', defaultValue_one: 'Deleted {{count}} model', count }),
            onUndo: () => {
                restore(modelsToDelete);
                setModels(prev => insertById(prev, modelsToDelete, mergeRecords));
            },
            duration: 5000
        });
    }, [setModels, setUndoToast, ignore, restore, t]);

    /**
     * Bulk delete selected models, after the user confirms in the themed dialog.
     *
     * `shown` is the filtered list. Selected models outside it cannot be seen, so
     * the dialog says how many there are and offers to leave them alone.
     */
    const handleBulkDelete = useCallback((shown: Model[]) => {
        const selected = models.filter(m => selectedIds.has(m.id));
        if (selected.length === 0) return;
        const shownIds = new Set(shown.map(m => m.id));
        const visible = selected.filter(m => shownIds.has(m.id));
        const hidden = selected.length - visible.length;

        const remove = (modelsToDelete: Model[]) => {
            handleUndoableDelete(modelsToDelete);
            addConsoleLog(`Bulk deleted ${modelsToDelete.length} models.`);
        };
        showConfirmation({
            title: t('confirmations.deleteSelected', { count: selected.length }),
            message: hidden > 0
                ? t('confirmations.deleteSelectedHidden', { defaultValue: 'Your filters hide {{hidden}} of them. They would be deleted too.', hidden })
                : undefined,
            type: 'danger',
            confirmText: hidden > 0
                ? t('confirmations.deleteAllSelected', { defaultValue: 'Delete all {{total}}', total: selected.length })
                : t('common.delete'),
            alternative: hidden > 0 && visible.length > 0
                ? {
                    text: t('confirmations.deleteVisibleOnly', { defaultValue: 'Delete only the {{visible}} shown', visible: visible.length }),
                    onConfirm: () => remove(visible),
                }
                : undefined,
            onConfirm: () => remove(selected),
        });
    }, [models, selectedIds, handleUndoableDelete, addConsoleLog, t]);

    /**
     * Bulk export selected models
     */
    const handleBulkExport = useCallback(() => {
        const modelsToExport = models.filter(m => selectedIds.has(m.id));
        exportModels({ format: 'json', models: modelsToExport });
        addConsoleLog(`Exported ${modelsToExport.length} models.`);
    }, [models, selectedIds, addConsoleLog]);

    /**
     * Clear all selections
     */
    const clearSelection = useCallback(() => {
        setSelectedIds(new Set());
    }, []);

    return {
        selectedIds,
        handleSelect,
        handleSelectAll,
        handleUndoableDelete,
        handleBulkDelete,
        handleBulkExport,
        clearSelection,
        selectedCount: selectedIds.size
    };
}
