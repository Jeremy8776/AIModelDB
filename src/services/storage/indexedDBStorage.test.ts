// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { model } from '../mcp/agentFixtures.test-utils';
import { applyModelChanges, closeDatabase, deleteDatabase, loadModels, saveModels } from './indexedDBStorage';

afterEach(() => { vi.restoreAllMocks(); });

describe('a save that fails', () => {
    it('rejects and keeps the old list when the transaction is aborted', async () => {
        await saveModels([model({ id: 'old' })]);
        const put = IDBObjectStore.prototype.put;
        vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown) {
            const request = put.call(this, value);
            request.addEventListener('success', () => this.transaction.abort()); // what a full disk does
            return request;
        });
        await expect(saveModels([model({ id: 'new' })])).rejects.toBeTruthy();
        vi.restoreAllMocks();
        expect((await loadModels()).map(m => m.id)).toEqual(['old']);
    });

    it.each([
        ['saveModels', (list: ReturnType<typeof model>[]) => saveModels(list)],
        ['applyModelChanges', (list: ReturnType<typeof model>[]) => applyModelChanges(list, [])],
    ])('%s stores the rest and names a model that cannot be stored', async (_name, save) => {
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        const broken = model({ id: 'bad', name: 'Broken', analytics: { fn: () => 1 } as never });
        await expect(save([broken, model({ id: 'good' })])).rejects.toThrow(/1 models could not be saved \(first: Broken\)/);
        expect((await loadModels()).map(m => m.id)).toContain('good');
    });
});

describe('deleting the database', () => {
    it('does not wait forever when two parts of the app opened it at the same time', async () => {
        await saveModels([model({ id: 'old' })]);
        closeDatabase();
        await Promise.all([loadModels(), loadModels()]);
        await deleteDatabase();
        expect(await loadModels()).toEqual([]);
    });
});
