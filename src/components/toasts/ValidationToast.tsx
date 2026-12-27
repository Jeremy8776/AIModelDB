/**
 * Validation Toast Component
 * 
 * Toast notification displayed after validation operations complete.
 * Shows summary of validated and failed models.
 * 
 * @module ValidationToast
 */

import { Check, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ValidationSummary } from '../../hooks/useModelValidation';

export interface ValidationToastData {
    completed: number;
    failed: number;
    summary?: ValidationSummary;
}

export interface ValidationToastProps {
    validationToast: ValidationToastData;
    onDismiss: () => void;
    onViewDetails?: () => void;
    theme: 'light' | 'dark';
}

export function ValidationToast({ validationToast, onDismiss, onViewDetails, theme }: ValidationToastProps) {
    const { t } = useTranslation();
    return (
        <div
            className={`fixed bottom-20 end-4 z-50 rounded-xl border px-3 py-2 shadow-lg flex items-center gap-2 ${theme === 'dark'
                ? 'border-zinc-800 bg-black text-zinc-100'
                : 'border-zinc-200 bg-white text-zinc-900'
                }`}
        >
            <Check className="h-4 w-4 text-green-500" />
            <div className="flex flex-col">
                <span className="text-sm">
                    {t('toast.validationComplete', { defaultValue: 'Validation complete: {{completed}} validated', completed: validationToast.completed })}
                    {validationToast.failed > 0 && ` · ${t('toast.validationFailed', { defaultValue: '{{failed}} failed', failed: validationToast.failed })}`}
                </span>
                {validationToast.summary && (
                    <span className="text-[10px] opacity-70">
                        {[
                            t('toast.validationUpdated', { defaultValue: '{{updated}} updated', updated: validationToast.summary.modelsUpdated }),
                            validationToast.summary.webSearchUsed
                                ? t('toast.webSearchUsed', { defaultValue: 'web search used' })
                                : t('toast.localOnly', { defaultValue: 'local only' }),
                        ].join(' · ')}
                    </span>
                )}
            </div>

            {validationToast.summary && onViewDetails && (
                <button
                    className={`ms-2 rounded-lg px-2 py-1 text-xs flex items-center gap-1 ${theme === 'dark' ? 'bg-zinc-800 hover:bg-zinc-700' : 'bg-zinc-100 hover:bg-zinc-200'}`}
                    onClick={onViewDetails}
                >
                    <FileText size={12} />
                    {t('toast.details', { defaultValue: 'Details' })}
                </button>
            )}

            <button
                className={`ms-1 rounded-lg px-2 py-0.5 text-xs ${theme === 'dark' ? 'hover:bg-zinc-800' : 'hover:bg-zinc-100'
                    }`}
                onClick={onDismiss}
            >
                {t('common.dismiss', { defaultValue: 'Dismiss' })}
            </button>
        </div>
    );
}
