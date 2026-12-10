import React from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isHostedBuild } from '../utils/hosted';

interface SectionEmptyStateProps {
    title: string;
    description: string;
    onSyncAll: () => void;
    onImportCustom: () => void;
}

export function SectionEmptyState({ title, description, onSyncAll, onImportCustom }: SectionEmptyStateProps) {
    const { t } = useTranslation();
    // The hosted offline build has no sync: show import only, with text that does not mention sync.
    const hosted = isHostedBuild();
    return (
        <div className="flex flex-col items-center justify-center min-h-[36vh] p-8 text-center">
            <div className="max-w-xl">
                <h2 className="text-xl font-semibold mb-2">{title}</h2>
                <p className="text-sm text-text-secondary mb-5">{hosted ? t('hosted.emptySection') : description}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                    {!hosted && (
                    <button
                        type="button"
                        onClick={onSyncAll}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium bg-accent text-white hover:bg-accent-dark"
                    >
                        <RefreshCw className="size-4" />
                        {t('emptyState.syncAll')}
                    </button>
                    )}
                    <button
                        type="button"
                        onClick={onImportCustom}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium border border-border bg-bg-card text-text hover:bg-bg/70"
                    >
                        <Upload className="size-4" />
                        {t('emptyState.importCustom')}
                    </button>
                </div>
            </div>
        </div>
    );
}
