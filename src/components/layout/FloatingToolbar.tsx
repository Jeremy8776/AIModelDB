import React from 'react';
import { Model } from '../../types';
import { Trash2, Download, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ModelComparison } from '../ModelComparison';
import { MAX_COMPARE, MIN_COMPARE } from '../../utils/compareModels';

interface FloatingToolbarProps {
    selectedIds: Set<string>;
    /** The whole list, so a selection made on several pages stays together. */
    models: Model[];
    theme: 'light' | 'dark';
    onBulkDelete: () => void;
    onBulkExport: () => void;
    onSelectAll: (selected: boolean) => void;
}

export function FloatingToolbar({
    selectedIds,
    models,
    theme,
    onBulkDelete,
    onBulkExport,
    onSelectAll
}: FloatingToolbarProps) {
    const { t } = useTranslation();
    const [isComparing, setIsComparing] = React.useState(false);

    const hasSelection = selectedIds && selectedIds.size > 0;
    const floatingBarBg = theme === 'dark' ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-gray-200 text-gray-800 shadow-lg';

    // In the order in which the user picked them.
    const selectedModels = React.useMemo(() => {
        if (!hasSelection) return [];
        const byId = new Map(models.map(m => [m.id, m]));
        return [...selectedIds].flatMap(id => byId.get(id) ?? []);
    }, [models, selectedIds, hasSelection]);

    const canCompare = selectedModels.length >= MIN_COMPARE && selectedModels.length <= MAX_COMPARE;
    const compareHint = canCompare ? undefined : t('selectionBar.compareLimit', { defaultValue: 'Select {{min}} to {{max}} models to compare them', min: MIN_COMPARE, max: MAX_COMPARE });

    return (
        <>
            <div className={`fixed bottom-6 left-1/2 transform -translate-x-1/2 z-50 transition-all duration-300 ${hasSelection ? 'translate-y-0 opacity-100' : 'translate-y-20 opacity-0 pointer-events-none'}`}>
                <div className={`flex items-center gap-4 px-6 py-3 rounded-full border ${floatingBarBg}`}>
                    <span className="font-medium text-sm whitespace-nowrap px-2">
                        {t('selectionBar.selected', { defaultValue: '{{total}} selected', total: selectedIds?.size ?? 0 })}
                    </span>

                    <div className="h-4 w-px bg-current opacity-20"></div>
                    {/* Not `disabled`: the keyboard and a screen reader must still reach the reason. */}
                    <button
                        type="button"
                        onClick={() => canCompare && setIsComparing(true)}
                        aria-disabled={!canCompare}
                        title={compareHint}
                        aria-description={compareHint}
                        className={`px-3 py-1.5 rounded-full bg-accent text-white text-xs font-bold whitespace-nowrap ${canCompare ? 'hover:opacity-90' : 'cursor-not-allowed opacity-50'}`}
                    >
                        {t('selectionBar.compare', { defaultValue: 'Compare ({{total}})', total: selectedModels.length })}
                    </button>

                    <div className="h-4 w-px bg-current opacity-20"></div>
                    <button
                        onClick={onBulkExport}
                        className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                        title={t('selectionBar.export', { defaultValue: 'Export selected' })}
                        aria-label={t('selectionBar.export', { defaultValue: 'Export selected' })}
                    >
                        <Download size={18} />
                    </button>
                    <button
                        onClick={onBulkDelete}
                        className="p-2 rounded-full hover:bg-red-500/10 text-red-500 transition-colors"
                        title={t('selectionBar.delete', { defaultValue: 'Delete selected' })}
                        aria-label={t('selectionBar.delete', { defaultValue: 'Delete selected' })}
                    >
                        <Trash2 size={18} />
                    </button>
                    <div className="h-4 w-px bg-current opacity-20"></div>
                    <button
                        onClick={() => onSelectAll && onSelectAll(false)}
                        className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                        title={t('selectionBar.clear', { defaultValue: 'Clear selection' })}
                        aria-label={t('selectionBar.clear', { defaultValue: 'Clear selection' })}
                    >
                        <X size={18} />
                    </button>
                </div>
            </div>

            {/* Comparison View Modal */}
            {isComparing && (
                <ModelComparison
                    models={selectedModels}
                    onClose={() => setIsComparing(false)}
                />
            )}
        </>
    );
}
