/** How many sources failed in the sync that a toast reports on. */
import { splitSyncErrors } from '../../services/sync/sourceError';
import type { ImportToastData } from '../../hooks/useModalState';

interface SyncErrors {
    models: readonly unknown[];
    mcp?: string | null;
    skills?: string | null;
}

export function countFailedSources(toast: ImportToastData | null, errors: SyncErrors): number {
    if (toast?.scope !== 'sync') return 0;
    // Only the sync of all three lists has a breakdown. After a sync of models
    // alone, the errors of the other two lists are from an earlier run.
    const others = toast.entityBreakdown ? [errors.mcp, errors.skills] : [];
    return errors.models.length + others.reduce((sum, text) => sum + (text ? splitSyncErrors(text).length : 0), 0);
}
