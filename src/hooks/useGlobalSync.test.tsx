/** The Sync button while the setup wizard is open: MCP and Skills must wait for the choices made in it. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useGlobalSync } from './useGlobalSync';

type Args = Parameters<typeof useGlobalSync>;

function mount({ empty }: { empty: boolean }) {
    /** What each list was asked to sync with: the sources of the render its syncAll came from. */
    const started: string[] = [];
    let state = { wizard: false, sources: 'before the wizard' };
    const setState = (change: Partial<typeof state>) => { state = { ...state, ...change }; };
    const useSubject = () => {
        const { wizard, sources } = state;
        const list = (name: string) => ({ isSyncing: false, cancelSync: vi.fn(), syncAll: vi.fn(() => { started.push(`${name}: ${sources}`); }) });
        const controller = {
            models: empty ? [] : [{ id: 'm' }], syncState: { isSyncing: false }, isSaving: false, lastMergeStats: null,
            modalState: { showOnboarding: wizard, setImportToast: vi.fn() },
            handleSyncWithApiCheck: () => { if (empty) setState({ wizard: true }); else started.push(`models: ${sources}`); },
            syncAll: vi.fn(),
        };
        return useGlobalSync(
            controller as unknown as Args[0],
            { ...list('mcp'), servers: [] } as unknown as Args[1],
            { ...list('skills'), skills: [] } as unknown as Args[2],
        );
    };
    const { result, rerender } = renderHook(useSubject);
    return { started, sync: () => act(() => { result.current.handleSync(); }), cancel: () => act(() => { result.current.handleCancelSync(); }), change: (next: Partial<typeof state>) => { setState(next); rerender(); } };
}

describe('useGlobalSync', () => {
    it('syncs all three lists at once when there is no wizard to wait for', () => {
        const { started, sync, change } = mount({ empty: false });
        sync();
        change({});
        expect(started).toEqual(['models: before the wizard', 'mcp: before the wizard', 'skills: before the wizard']);
    });

    it('contacts no MCP or Skills source until the wizard closes, then uses the settings saved in it', () => {
        const { started, sync, change } = mount({ empty: true });
        sync();
        change({});
        expect(started).toEqual([]);
        change({ sources: 'chosen in the wizard' });
        change({ wizard: false });
        change({});
        expect(started).toEqual(['mcp: chosen in the wizard', 'skills: chosen in the wizard']);
    });

    it('forgets the waiting sync on Cancel', () => {
        const { started, sync, cancel, change } = mount({ empty: true });
        sync();
        cancel();
        change({ wizard: false });
        expect(started).toEqual([]);
    });
});
