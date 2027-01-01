/**
 * The backup before anything that changes many records at once (a sync, an AI validation).
 *
 * `backUp` resolves to true when the work may go on: the snapshot is saved, or the user was
 * told there is none and chose to go on without it.
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { Model } from '../types';
import { SnapshotKind, SnapshotRecords, takeSnapshot } from '../services/storage/snapshots';
import { useAskUser } from './useAskUser';

export type SaveSnapshot<T = Model> = (records: T[], description: string) => Promise<boolean>;
export type BackUp<T = Model> = (records: T[], description: string, signal?: AbortSignal) => Promise<boolean>;

let lastQuestion: Promise<unknown> = Promise.resolve();

export function useBackup<T = Model>(saveSnapshot: SaveSnapshot<T>): BackUp<T> {
    const { t } = useTranslation();
    const ask = useAskUser();
    return useCallback(async (records, description, signal) => {
        if (records.length === 0 || await saveSnapshot(records, description)) return true;
        // Models, MCP servers and skills start together, and a second question would replace the first.
        const answer = lastQuestion.then(() => ask({
            title: t('backup.failedTitle', { defaultValue: 'No backup could be saved' }),
            message: t('backup.failedMessage', { defaultValue: 'If you go on, you cannot go back to the database as it is now. The disk may be full. Go on without a backup?' }),
            confirmText: t('backup.continueWithout', { defaultValue: 'Go on without a backup' }),
        }, signal));
        lastQuestion = answer;
        return answer;
    }, [saveSnapshot, ask, t]);
}

/** The same before a sync of MCP servers or skills. */
export function useListBackup<K extends SnapshotKind>(kind: K): BackUp<SnapshotRecords[K]> {
    const save = useCallback<SaveSnapshot<SnapshotRecords[K]>>(async (records, description) => {
        try {
            await takeSnapshot(kind, records, { description, origin: 'sync' });
            return true;
        } catch (error) {
            console.error('Failed to save snapshot', error);
            return false;
        }
    }, [kind]);
    return useBackup(save);
}
