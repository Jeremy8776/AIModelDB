/**
 * The "What is new" view: follows each sync, and filters the three tabs to records that a sync
 * brought in lately.
 *
 * Invariant: `keep` only changes when the view or the dates change, so the lists are not
 * searched again for nothing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EntityType, Model } from '../types';
import {
    beginHistory, endHistory, isNewSince, loadRecordHistory, useRecordHistory, type Lists, type NewSince,
} from '../services/recordHistory';
import { isRepackagedCopy } from '../utils/modelCopies';
import type { MergeableRecord } from '../utils/recordIds';

export type WhatIsNew = ReturnType<typeof useWhatIsNew>;

/** Leaves the records of the open view. The same list comes back while the view is closed. */
export type KeepNew = <T extends MergeableRecord>(kind: EntityType, records: T[]) => T[];

export const keepAll: KeepNew = (_kind, records) => records;

export function useWhatIsNew() {
    const history = useRecordHistory();
    const [since, setSince] = useState<NewSince | null>(null);
    const [showCopies, setShowCopies] = useState(false);

    useEffect(() => { void loadRecordHistory(); }, []);

    const keep = useCallback<KeepNew>((kind, records) => (since === null ? records : records.filter(record =>
        isNewSince(history, kind, record, since)
        && (showCopies || kind !== 'models' || !isRepackagedCopy(record as unknown as Model))
    )), [history, since, showCopies]);

    return { history, since, setSince, showCopies, setShowCopies, keep };
}

/** Tells the history when a sync starts and ends. Returns what the view can show. */
export function useNewRecordCounts({ history, since }: WhatIsNew, lists: Lists, isSyncing: boolean) {
    const latest = useRef(lists);
    useEffect(() => { latest.current = lists; });
    const wasSyncing = useRef(false);

    useEffect(() => {
        if (isSyncing === wasSyncing.current) return;
        wasSyncing.current = isSyncing;
        if (isSyncing) beginHistory(latest.current);
        else void endHistory(latest.current);
    }, [isSyncing]);

    const { models, mcp, skills } = lists;
    return useMemo(() => {
        const count = (range: NewSince) => ({
            models: models.filter(record => isNewSince(history, 'models', record, range)).length,
            mcp: mcp.filter(record => isNewSince(history, 'mcp', record, range)).length,
            skills: skills.filter(record => isNewSince(history, 'skills', record, range)).length,
        });
        const lastSync = count('sync');
        return {
            lastSyncTotal: lastSync.models + lastSync.mcp + lastSync.skills,
            /** Repackaged copies among the new models of the open view. */
            copies: since === null ? 0 : (models as Model[]).filter(model => isRepackagedCopy(model) && isNewSince(history, 'models', model, since)).length,
        };
    }, [history, since, models, mcp, skills]);
}
