import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearEntityList, loadEntityList, saveEntityList } from '../services/storage/entityStorage';
import { commitSourceSync, planSourceSync } from '../services/sync/syncCursor';
import { SHOW_CONFIRMATION_EVENT } from '../utils/confirmation';
import { useEntityList } from './useEntityStore';

const KEY = 'aiModelDB_testList';
type Item = { id: string };
const restore = (raw: unknown) => (Array.isArray(raw) ? raw as Item[] : []);

let local: Map<string, string>;
beforeEach(async () => {
    local = new Map();
    vi.mocked(localStorage.getItem).mockImplementation(key => local.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { local.set(key, value); });
    vi.mocked(localStorage.removeItem).mockImplementation(key => { local.delete(key); });
    await clearEntityList(KEY);
});
afterEach(() => { vi.restoreAllMocks(); });

async function mount() {
    const hook = renderHook(() => useEntityList<Item>(KEY, restore, 0));
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    return hook;
}

describe('useEntityList', () => {
    it('loads the fallback copy when it is newer, and moves it into IndexedDB', async () => {
        await saveEntityList(KEY, [{ id: 'old' }]);
        local.set(KEY, JSON.stringify([{ id: 'new' }]));
        local.set(`${KEY}_savedAt`, '2999-01-01T00:00:00.000Z');
        const { result } = await mount();
        expect(result.current.items).toEqual([{ id: 'new' }]);
        await waitFor(async () => expect(await loadEntityList(KEY)).toEqual([{ id: 'new' }]));
        await waitFor(() => expect(local.size).toBe(0));
    });

    it('ignores a fallback copy that is older or has no time', async () => {
        await saveEntityList(KEY, [{ id: 'stored' }]);
        local.set(KEY, JSON.stringify([{ id: 'stale' }]));
        expect((await mount()).result.current.items).toEqual([{ id: 'stored' }]);
        local.set(`${KEY}_savedAt`, '2000-01-01T00:00:00.000Z');
        expect((await mount()).result.current.items).toEqual([{ id: 'stored' }]);
    });

    it('tells the user when neither store takes the list', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        const notices: string[] = [];
        const listen = (event: Event) => notices.push((event as CustomEvent).detail.type);
        window.addEventListener(SHOW_CONFIRMATION_EVENT, listen);
        const { result, unmount } = await mount();
        vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('disk full'); });
        vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error('quota'); });
        act(() => result.current.setItems([{ id: 'x' }]));
        await waitFor(() => expect(result.current.persistError).toBe('quota'));
        expect(notices).toEqual(['error']);
        window.removeEventListener(SHOW_CONFIRMATION_EVENT, listen);
        unmount();
    });

    it('reports a list it cannot read, and saves over it only after startEmpty', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        await saveEntityList(KEY, [{ id: 'a' }, { id: 'b' }]);
        const read = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(() => { throw new Error('unreadable'); });
        const { result } = renderHook(() => useEntityList<Item>(KEY, restore, 0));
        await waitFor(() => expect(result.current.loadError).toBe('unreadable'), { timeout: 4000 });
        act(() => result.current.setItems([{ id: 'from-a-sync' }]));
        await act(() => new Promise(resolve => { setTimeout(resolve, 50); }));
        read.mockRestore();
        expect(await loadEntityList(KEY)).toEqual([{ id: 'a' }, { id: 'b' }]);

        commitSourceSync('registry', planSourceSync('registry'), Date.now());
        act(() => result.current.startEmpty());
        expect(planSourceSync('registry').mode).toBe('full');
        expect(result.current.loadError).toBeNull();
        await waitFor(async () => expect(await loadEntityList(KEY)).toEqual([]));
    });
});
