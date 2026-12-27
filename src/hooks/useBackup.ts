/**
 * The backup before anything that changes many records at once (a sync, an AI validation).
 *
 * `backUp` resolves to true when the work may go on: the snapshot is saved, or the user was
 * told there is none and chose to go on without it.
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { Model } from '../types';
import { useAskUser } from './useAskUser';

export type SaveSnapshot = (models: Model[], description: string) => Promise<boolean>;
export type BackUp = (models: Model[], description: string, signal?: AbortSignal) => Promise<boolean>;

export function useBackup(saveSnapshot: SaveSnapshot): BackUp {
    const { t } = useTranslation();
    const ask = useAskUser();
    return useCallback(async (models, description, signal) => {
        if (models.length === 0 || await saveSnapshot(models, description)) return true;
        return ask({
            title: t('backup.failedTitle', { defaultValue: 'No backup could be saved' }),
            message: t('backup.failedMessage', { defaultValue: 'If you go on, you cannot go back to the database as it is now. The disk may be full. Go on without a backup?' }),
            confirmText: t('backup.continueWithout', { defaultValue: 'Go on without a backup' }),
        }, signal);
    }, [saveSnapshot, ask, t]);
}
