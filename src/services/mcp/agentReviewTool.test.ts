import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addPending, getReviewState, resetReviewStoreForTests, setReviewApplier } from './agentReviewStore';
import { buildFlagChange, type PendingChange } from './agentReview';
import { APPROVE_REFUSED, runReviewChange } from './agentReviewTool';

vi.mock('../storage/entityStorage', () => ({
    loadEntityList: vi.fn(async () => null),
    saveEntityList: vi.fn(async () => undefined),
}));

const edit = (id: string): PendingChange => ({
    id, type: 'edit', tool: 'enrich_model', args: {}, kind: 'model', recordId: 'm1', recordName: 'Model 1',
    createdAt: '2026-12-14T00:00:00.000Z', evidence_url: 'https://example.com', changes: [{ field: 'parameters', before: '(none)', after: '8B' }],
});
const flag = (id: string) => buildFlagChange(id, { kind: 'model', id: 'm2', name: 'Model 2', reason: 'Gone', evidence_url: 'https://example.com' }, 'Claude');

describe('review_change in the renderer', () => {
    const applier = { approve: vi.fn(async () => undefined), resolveFlag: vi.fn(async () => undefined) };
    beforeEach(() => {
        resetReviewStoreForTests();
        applier.approve.mockClear();
        applier.resolveFlag.mockClear();
        setReviewApplier(applier);
    });

    it('refuses an untrusted client and leaves the change pending', async () => {
        addPending(edit('a'));
        await expect(runReviewChange({ review_id: 'a', decision: 'approve' }, {})).rejects.toThrow(APPROVE_REFUSED);
        await expect(runReviewChange({ review_id: 'a', decision: 'approve' }, { approveInChat: false })).rejects.toThrow(APPROVE_REFUSED);
        expect(applier.approve).not.toHaveBeenCalled();
        expect(getReviewState().pending).toHaveLength(1);
    });

    it('applies a trusted approval through the same path as the app', async () => {
        addPending(edit('a'));
        await expect(runReviewChange({ review_id: 'a', decision: 'approve' }, { approveInChat: true }))
            .resolves.toEqual({ review_id: 'a', id: 'm1', status: 'approved' });
        expect(applier.approve).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
        expect(getReviewState().pending).toHaveLength(0);
    });

    it('rejects without applying anything', async () => {
        addPending(edit('a'));
        await expect(runReviewChange({ review_id: 'a', decision: 'reject' }, { approveInChat: true })).resolves.toMatchObject({ status: 'rejected' });
        expect(applier.approve).not.toHaveBeenCalled();
        expect(getReviewState().pending).toHaveLength(0);
    });

    it('answers a flag with keep or remove only', async () => {
        addPending(flag('f'));
        await expect(runReviewChange({ review_id: 'f', decision: 'approve' }, { approveInChat: true })).rejects.toThrow(/keep or remove/);
        await expect(runReviewChange({ review_id: 'f', decision: 'remove' }, { approveInChat: true })).resolves.toMatchObject({ status: 'removed', id: 'm2' });
        expect(applier.resolveFlag).toHaveBeenCalledWith(expect.objectContaining({ id: 'f' }), false);
    });

    it('says so when the change was already answered', async () => {
        await expect(runReviewChange({ review_id: 'gone', decision: 'approve' }, { approveInChat: true })).rejects.toThrow(/no longer pending/);
        await expect(runReviewChange({ review_id: 'x', decision: 'delete' }, { approveInChat: true })).rejects.toThrow(/decision/);
    });
});
