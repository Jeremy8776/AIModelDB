/**
 * The bar at the bottom of the window while records are selected, on every tab.
 * It is not rendered without a selection: a hidden bar would still hold three Tab stops.
 */
import { useState } from 'react';
import { Trash2, Download, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Model } from '../../types';
import { ModelComparison } from '../ModelComparison';
import { MAX_COMPARE, MIN_COMPARE } from '../../utils/compareModels';

interface FloatingToolbarProps {
    /** How many records are selected, also on other pages. */
    count: number;
    /** The selected models in the order in which the user picked them. Left out on a tab that cannot compare. */
    compare?: Model[];
    theme: 'light' | 'dark';
    onDelete: () => void;
    onExport: () => void;
    onClear: () => void;
}

export function FloatingToolbar(props: FloatingToolbarProps) {
    return props.count > 0 ? <SelectionBar {...props} /> : null;
}

const Divider = () => <div className="h-4 w-px bg-current opacity-20" />;

function SelectionBar({ count, compare, theme, onDelete, onExport, onClear }: FloatingToolbarProps) {
    const { t } = useTranslation();
    const [isComparing, setIsComparing] = useState(false);
    const colors = theme === 'dark' ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-gray-200 text-gray-800 shadow-lg';
    const iconButton = 'p-2 rounded-full transition-colors';

    const canCompare = compare !== undefined && compare.length >= MIN_COMPARE && compare.length <= MAX_COMPARE;
    const compareHint = canCompare ? undefined : t('selectionBar.compareLimit', { defaultValue: 'Select {{min}} to {{max}} models to compare them', min: MIN_COMPARE, max: MAX_COMPARE });
    const exportLabel = t('selectionBar.export', { defaultValue: 'Export selected' });
    const deleteLabel = t('selectionBar.delete', { defaultValue: 'Delete selected' });
    const clearLabel = t('selectionBar.clear', { defaultValue: 'Clear selection' });
    const selectedLabel = t('selectionBar.selected', { defaultValue: '{{total}} selected', total: count });

    return (
        <>
            <div role="group" aria-label={selectedLabel} className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
                <div className={`flex items-center gap-4 rounded-full border px-6 py-3 ${colors}`}>
                    <span className="whitespace-nowrap px-2 text-sm font-medium">{selectedLabel}</span>

                    {compare && (
                        <>
                            <Divider />
                            {/* Not `disabled`: the keyboard and a screen reader must still reach the reason. */}
                            <button
                                type="button"
                                onClick={() => canCompare && setIsComparing(true)}
                                aria-disabled={!canCompare}
                                title={compareHint}
                                aria-description={compareHint}
                                className={`px-3 py-1.5 rounded-full bg-accent text-white text-xs font-bold whitespace-nowrap ${canCompare ? 'hover:opacity-90' : 'cursor-not-allowed opacity-50'}`}
                            >
                                {t('selectionBar.compare', { defaultValue: 'Compare ({{total}})', total: compare.length })}
                            </button>
                        </>
                    )}

                    <Divider />
                    <button type="button" onClick={onExport} className={`${iconButton} hover:bg-black/5 dark:hover:bg-white/10`} title={exportLabel} aria-label={exportLabel}>
                        <Download size={18} />
                    </button>
                    <button type="button" onClick={onDelete} className={`${iconButton} text-red-500 hover:bg-red-500/10`} title={deleteLabel} aria-label={deleteLabel}>
                        <Trash2 size={18} />
                    </button>
                    <Divider />
                    <button type="button" onClick={onClear} className={`${iconButton} hover:bg-black/5 dark:hover:bg-white/10`} title={clearLabel} aria-label={clearLabel}>
                        <X size={18} />
                    </button>
                </div>
            </div>

            {compare && isComparing && <ModelComparison models={compare} onClose={() => setIsComparing(false)} />}
        </>
    );
}
