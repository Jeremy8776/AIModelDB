import React from 'react';
import { useTranslation } from 'react-i18next';
import { Skill } from '../../types';
import { SkillsTable } from './SkillsTable';
import { SkillSortKey } from './SkillsTableHeader';
import { SectionEmptyState } from '../SectionEmptyState';
import { SyncErrorBanner } from '../SyncErrorBanner';

/**
 * Skills tab content. Slots into MainLayout's content area exactly where
 * ModelTable / MCPView go — same outer dimensions and table chrome via
 * SkillsTable. Empty/error states sit above the table.
 */

export interface SkillsViewProps {
    skills: Skill[];
    totalCount: number;
    isSyncing: boolean;
    lastError?: string | null;
    /** Turns off a source that refuses this region. */
    onTurnOffSource: (sourceId: string) => void;
    sortKey: SkillSortKey;
    sortDirection: 'asc' | 'desc';
    onSortChange: (key: SkillSortKey, direction: 'asc' | 'desc') => void;
    activeSkillId: string | null;
    onOpen: (skill: Skill) => void;
    onToggleFavorite: (id: string) => void;
    onSyncAll: () => void;
    onImportCustom: () => void;
    theme: 'light' | 'dark';
}

export function SkillsView({
    skills,
    totalCount,
    isSyncing,
    lastError,
    onTurnOffSource,
    sortKey,
    sortDirection,
    onSortChange,
    activeSkillId,
    onOpen,
    onToggleFavorite,
    onSyncAll,
    onImportCustom,
    theme,
}: SkillsViewProps) {
    const { t } = useTranslation();

    const table = (
        <SkillsTable
            skills={skills}
            sortKey={sortKey}
            sortDirection={sortDirection}
            onSortChange={onSortChange}
            onOpen={(s) => onOpen(s)}
            theme={theme}
            activeSkillId={activeSkillId}
            onToggleFavorite={onToggleFavorite}
        />
    );

    if (lastError) {
        return (
            <div className="space-y-2">
                <SyncErrorBanner message={lastError} theme={theme} onRetry={onSyncAll} isSyncing={isSyncing} onTurnOff={onTurnOffSource} />
                {skills.length > 0 && table}
                {totalCount === 0 && !isSyncing && (
                    <SectionEmptyState
                        title={t('skills.empty.title', { defaultValue: 'No skills in the local database' })}
                        description={t('skills.empty.desc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' })}
                        onSyncAll={onSyncAll}
                        onImportCustom={onImportCustom}
                    />
                )}
            </div>
        );
    }

    if (totalCount === 0 && !isSyncing) {
        return (
            <SectionEmptyState
                title={t('skills.empty.title', { defaultValue: 'No skills in the local database' })}
                description={t('skills.empty.desc', { defaultValue: 'Use Sync All to refresh every enabled source, or import custom data when you want to manage this section manually.' })}
                onSyncAll={onSyncAll}
                onImportCustom={onImportCustom}
            />
        );
    }

    if (skills.length === 0 && totalCount > 0 && !isSyncing) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[30vh] p-8 text-center">
                <p className="text-sm text-text-secondary">
                    {t('skills.empty.noMatches', { defaultValue: 'No skills match the current filters.' })}
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            {table}
        </div>
    );
}
