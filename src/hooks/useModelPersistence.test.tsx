/** What loading repairs is also written back, and a clean list is not rewritten. */
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { licenseInfoFrom } from '../services/api/utils/license-utils';
import { model } from '../services/mcp/agentFixtures.test-utils';
import * as storage from '../services/storage';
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

beforeEach(async () => {
    localStorage.clear();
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
});
