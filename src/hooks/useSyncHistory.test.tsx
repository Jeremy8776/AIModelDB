import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';

const idb = vi.hoisted(() => ({
    saveSnapshot: vi.fn(), getSnapshots: vi.fn(), getSnapshotRecords: vi.fn(), deleteSnapshot: vi.fn(), clearSnapshots: vi.fn(),
    buildMeta: vi.fn(() => ({ id: 'new' })),
}));
vi.mock('../services/storage/historyStorage', () => idb);
import { useSyncHistory } from './useSyncHistory';

const list = [model({ id: 'a' })];
const mount = async () => {
    const { result } = renderHook(() => useSyncHistory());
    await act(async () => { });
    return result;
};

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => { });
    idb.saveSnapshot.mockReset().mockResolvedValue(undefined);
    idb.getSnapshots.mockReset().mockResolvedValue([]);
    idb.deleteSnapshot.mockReset().mockResolvedValue(undefined);
});

describe('useSyncHistory.saveSnapshot', () => {
    it('answers false when the snapshot is not saved', async () => {
        const result = await mount();
        idb.saveSnapshot.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
        await act(async () => { expect(await result.current.saveSnapshot(list, 'x')).toBe(false); });
    });

    it('answers true once it is saved, also when removing an old one fails', async () => {
        const result = await mount();
        idb.getSnapshots.mockResolvedValue(Array.from({ length: 6 }, (_, i) => ({ id: `${i}` })));
        idb.deleteSnapshot.mockRejectedValue(new Error('locked'));
        await act(async () => { expect(await result.current.saveSnapshot(list, 'x')).toBe(true); });
        expect(idb.deleteSnapshot).toHaveBeenCalledWith('5');
        expect(result.current.history).toHaveLength(6);
    });
});
