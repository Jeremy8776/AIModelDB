/**
 * Import Toast Component
 * 
 * Toast notification displayed after import/sync operations complete.
 * Shows summary of found, added, updated, and flagged models.
 * 
 * @module ImportToast
 */

import { AlertTriangle, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ImportToastData } from '../../hooks/useModalState';

/**
 * Props for the ImportToast component
 */
export interface ImportToastProps {
    importToast: ImportToastData;
    /** Sources that failed in this sync. The banner above the table says which and why. */
    failedSources?: number;
    onDismiss: () => void;
    theme: 'light' | 'dark';
}

/**
 * Import toast notification component.
 * 
 * Displays a success message, or a warning when sources failed, with import statistics:
 * - Total models found
 * - Models updated
 * - New models added
 * - Models flagged (if any)
 * 
 * @param props - ImportToast component props
 * @returns JSX.Element
 */
export function ImportToast({ importToast, failedSources = 0, onDismiss, theme }: ImportToastProps) {
    const { t } = useTranslation();
    const isSync = importToast.scope === 'sync';
    const breakdown = importToast.entityBreakdown;

    return (
        <div
            className={`fixed bottom-8 left-1/2 transform -translate-x-1/2 z-[100] rounded-xl border px-3 py-3 shadow-lg flex items-start gap-3 ${theme === 'dark'
                ? 'border-zinc-800 bg-black text-zinc-100'
                : 'border-zinc-200 bg-white text-zinc-900'
                }`}
        >
            {failedSources > 0
                ? <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
                : <Check className="h-4 w-4 shrink-0 text-green-500 mt-0.5" />}
            <div className="text-sm leading-tight w-56">
                <div className="mb-2">
                    <span className="font-medium">
                        {failedSources > 0
                            ? t('toast.syncIncomplete', { defaultValue: 'Sync finished with errors. Failed sources: {{failed}}', failed: failedSources })
                            : isSync ? t('toast.syncComplete', { defaultValue: 'Source sync complete' }) : t('toast.importComplete', { defaultValue: 'Import complete' })}
                    </span>
                </div>
                <div className="space-y-1.5 text-xs opacity-90">
                    <div className="flex items-center justify-between">
                        <span className="opacity-70">{isSync ? t('toast.modelsFound', { defaultValue: 'Models found' }) : t('toast.rowsFound', { defaultValue: 'Rows found' })}</span>
                        <span className="font-medium">{importToast.found}</span>
                    </div>
                    {breakdown && (
                        <>
                            <div className="flex items-center justify-between">
                                <span className="opacity-70">{t('entityTabs.mcp', { defaultValue: 'MCP Servers' })}</span>
                                <span className="font-medium">{breakdown.mcp ?? 0}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="opacity-70">{t('entityTabs.skills', { defaultValue: 'Skills' })}</span>
                                <span className="font-medium">{breakdown.skills ?? 0}</span>
                            </div>
                        </>
                    )}
                    <div className="h-px bg-current opacity-10 my-1" />
                    <div className="flex items-center justify-between text-yellow-500/90">
                        <span>{t('toast.duplicates', { defaultValue: 'Dedupe hits' })}</span>
                        <span className="font-medium">{importToast.duplicates ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between text-red-500/90">
                        <span>{t('toast.blocked', { defaultValue: 'Blocked/NSFW' })}</span>
                        <span className="font-medium">{importToast.flagged ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between text-green-500/90">
                        <span>{t('toast.added', { defaultValue: 'New additions' })}</span>
                        <span className="font-medium">{importToast.added}</span>
                    </div>
                    <div className="flex items-center justify-between text-blue-500/90">
                        <span>{t('toast.updated', { defaultValue: 'Data Updated' })}</span>
                        <span className="font-medium">{importToast.updated}</span>
                    </div>
                </div>
            </div>
            <button
                className={`ms-2 rounded-lg px-2 py-0.5 text-xs ${theme === 'dark' ? 'hover:bg-zinc-800' : 'hover:bg-zinc-100'
                    }`}
                onClick={onDismiss}
            >
                {t('common.dismiss', { defaultValue: 'Dismiss' })}
            </button>
        </div>
    );
}
