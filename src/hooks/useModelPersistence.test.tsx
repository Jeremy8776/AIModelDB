/** What loading repairs is also written back, and a clean list is not rewritten. */
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { licenseInfoFrom } from '../services/api/utils/license-utils';
import { model } from '../services/mcp/agentFixtures.test-utils';
import * as storage from '../services/storage';
import { commitSourceSync, planSourceSync } from '../services/sync/syncCursor';
import type { Model } from '../types';
import { settingsWrapper } from './settings.test-utils';
import { useModelPersistence } from './useModelPersistence';

const invented = model({ id: 'civitai-dreamshaper', name: 'DreamShaper v8', source: 'Civitai' });
const good = model({ id: 'good', license: licenseInfoFrom('MIT') });
const wrong = model({ id: 'wrong', license: { ...licenseInfoFrom('CC-BY-NC-4.0'), commercial_use: true } });
const others = ['x', 'y', 'z', 'w'].map(id => model({ id }));

async function mount(stored: Model[]) {
    await storage.saveModels(stored);
    const { Wrapper } = settingsWrapper();
    const view = renderHook(() => useModelPersistence(), { wrapper: Wrapper });
    await waitFor(() => expect(view.result.current.isLoading).toBe(false));
    return view.result;
}

// The shared test setup gives an inert localStorage, so these tests get one that stores.
const local = new Map<string, string>();
beforeEach(async () => {
    local.clear();
    vi.mocked(localStorage.getItem).mockImplementation(key => local.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { local.set(key, value); });
    vi.mocked(localStorage.removeItem).mockImplementation(key => { local.delete(key); });
    await storage.clearModels();
});
afterEach(() => vi.restoreAllMocks());

describe('useModelPersistence', () => {
    it('drops the made-up Civitai models and corrects licences, on screen and on disk', async () => {
        const result = await mount([invented, good, wrong, ...others]);
        expect(result.current.models.map(m => m.id)).not.toContain(invented.id);
        await waitFor(async () => {
            const onDisk = await storage.loadModels();
            expect(onDisk.map(m => m.id).sort()).toEqual(['good', 'w', 'wrong', 'x', 'y', 'z']);
            expect(onDisk.find(m => m.id === 'wrong')?.license.commercial_use).toBe(false);
        }, { timeout: 3000 });
    });

    it('keeps a real Civitai model that has the same id or the same name', async () => {
        const result = await mount([{ ...invented, name: 'DreamShaper' }, { ...invented, id: 'civitai-4384' }]);
        expect(result.current.models).toHaveLength(2);
    });

    it('writes nothing when no record needed a repair', async () => {
        const result = await mount([good, ...others]);
        expect(result.current.models).toHaveLength(5);
        const rewrite = vi.spyOn(storage, 'saveModels');
        const patch = vi.spyOn(storage, 'applyModelChanges');
        await act(() => new Promise(resolve => { setTimeout(resolve, 700); }));
        expect(rewrite).not.toHaveBeenCalled();
        expect(patch).not.toHaveBeenCalled();
    });

    describe('when the database cannot be read', () => {
        const failed = new Error('Failed to read large IndexedDB value');
        const stored = Array.from({ length: 30 }, (_, i) => model({ id: `kept-${i}`, isFavorite: true }));
        const ids = async () => (await storage.loadModels()).map(m => m.id);
        const quiet = () => { vi.spyOn(console, 'error').mockImplementation(() => { }); vi.spyOn(console, 'warn').mockImplementation(() => { }); };

        it('tries again, and loads as usual when that works', async () => {
            quiet();
            vi.spyOn(storage, 'loadModels').mockRejectedValueOnce(failed);
            const result = await mount(stored);
            expect(result.current.loadError).toBeNull();
            expect(result.current.models).toHaveLength(30);
        });

        it('reports it and writes nothing over the stored models', async () => {
            quiet();
            const read = vi.spyOn(storage, 'loadModels').mockRejectedValue(failed);
            await storage.saveModels(stored);
            const { Wrapper } = settingsWrapper();
            const { result } = renderHook(() => useModelPersistence(), { wrapper: Wrapper });
            await waitFor(() => expect(result.current.loadError).toBe(failed.message), { timeout: 4000 });

            act(() => result.current.setModels([model({ id: 'from-a-sync' })]));
            await act(() => result.current.saveModelsNow());
            await act(() => new Promise(resolve => { setTimeout(resolve, 700); }));
            read.mockRestore();
            expect(await ids()).toHaveLength(30);

            // Only the user's own choice replaces them.
            commitSourceSync('ollama', planSourceSync('ollama'), Date.now());
            act(() => result.current.startWith([good, invented]));
            expect(result.current.models).toEqual([good]);
            expect(planSourceSync('ollama').mode).toBe('full');
            expect(result.current.loadError).toBeNull();
            await waitFor(async () => expect(await ids()).toEqual(['good']), { timeout: 3000 });
        });
    });

    describe('the list from before IndexedDB', () => {
        const open = async () => {
            const { Wrapper } = settingsWrapper();
            const view = renderHook(() => useModelPersistence(), { wrapper: Wrapper });
            await waitFor(() => expect(view.result.current.isLoading).toBe(false));
            return view;
        };
        beforeEach(() => localStorage.setItem('aiModelDB_models', JSON.stringify([good, ...others])));

        it.each([
            ['the user starts with an empty list', (hook: ReturnType<typeof useModelPersistence>) => hook.startWith([])],
            ['the user removes every model', (hook: ReturnType<typeof useModelPersistence>) => hook.setModels([])],
        ])('does not come back after %s', async (_name, empty) => {
            const first = await open();
            expect(first.result.current.models).toHaveLength(5);
            act(() => empty(first.result.current));
            await waitFor(async () => expect(await storage.loadModels()).toEqual([]), { timeout: 3000 });
            await waitFor(() => expect(first.result.current.isSaving).toBe(false));
            first.unmount();
            expect((await open()).result.current.models).toEqual([]);
        });

        it('stays when the save of the empty list failed', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => { });
            const { result } = await open();
            vi.spyOn(storage, 'saveModels').mockRejectedValue(new Error('disk full'));
            act(() => result.current.startWith([]));
            await act(() => result.current.saveModelsNow());
            expect(localStorage.getItem('aiModelDB_models')).not.toBeNull();
        });
    });

    it('a model removed while it is being saved does not stay on disk', async () => {
        const result = await mount([good, ...others]);
        const write = storage.applyModelChanges;
        vi.spyOn(storage, 'applyModelChanges').mockImplementation(async (...change) => {
            await new Promise(resolve => { setTimeout(resolve, 100); });
            await write(...change);
        });
        await act(async () => {
            const withExtra = [good, ...others, model({ id: 'short-lived' })];
            const adding = result.current.saveModelsNow(withExtra);
            const removing = result.current.saveModelsNow([good, ...others]);
            await Promise.all([adding, removing]);
        });
        expect((await storage.loadModels()).map(m => m.id)).not.toContain('short-lived');
    });
});
