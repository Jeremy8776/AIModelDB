import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import type { SyncSummary } from './useSyncState';
import { useMergeToast } from './useMergeToast';

function setup() {
    const setImportToast = vi.fn();
    const addConsoleLog = vi.fn();
    const hook = renderHook(() => {
        const [lastMergeStats, setStats] = useState<{ added: number; updated: number; duplicates?: number } | null>(null);
        const [syncSummary, setSyncSummary] = useState<SyncSummary | null>(null);
        const noteImport = useMergeToast({ lastMergeStats, syncSummary, setSyncSummary, setImportToast, addConsoleLog });
        return { setStats, setSyncSummary, noteImport };
    });
    return { hook, setImportToast };
}

describe('useMergeToast', () => {
    it('shows an import as an import, with the counts of the merge', () => {
        const { hook, setImportToast } = setup();
        act(() => {
            hook.result.current.noteImport(3);
            hook.result.current.setStats({ added: 2, updated: 1 });
        });
        expect(setImportToast).toHaveBeenCalledTimes(1);
        expect(setImportToast).toHaveBeenCalledWith(expect.objectContaining({ scope: 'import', found: 3, added: 2, updated: 1 }));
    });

    it('shows a sync once, with what the sync found', () => {
        const { hook, setImportToast } = setup();
        act(() => {
            hook.result.current.setSyncSummary({ found: 50, flagged: 4, duplicates: 6 });
            hook.result.current.setStats({ added: 10, updated: 5, duplicates: 1 });
        });
        expect(setImportToast).toHaveBeenCalledTimes(1);
        expect(setImportToast).toHaveBeenCalledWith(expect.objectContaining({ scope: 'sync', found: 50, flagged: 4, duplicates: 7 }));
    });

    it('does not call an import a sync after a sync that found nothing', () => {
        const { hook, setImportToast } = setup();
        act(() => hook.result.current.setSyncSummary({ found: 0, flagged: 0 }));
        act(() => {
            hook.result.current.noteImport(1);
            hook.result.current.setStats({ added: 1, updated: 0 });
        });
        expect(setImportToast).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'import', found: 1 }));
    });
});
