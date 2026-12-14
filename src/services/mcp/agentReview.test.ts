import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runAgentTool } from './agentTools';
import { buildFlagChange, buildPendingChange, displayValue, queuedValue, withoutRecord } from './agentReview';
import {
    addPending, approveChange, getReviewState, loadReviewStore, MAX_PENDING, recordValidation, rejectChange,
    resetReviewStoreForTests, resolveFlag, setReviewApplier,
} from './agentReviewStore';
import { EVIDENCE, model, server } from './agentFixtures.test-utils';

vi.mock('../storage/entityStorage', () => ({
    loadEntityList: vi.fn(async () => null),
    saveEntityList: vi.fn(async () => undefined),
}));

const data = () => ({ models: [model()], servers: [server()], skills: [] });

describe('buildPendingChange', () => {
    it('lists each changed field with its current and proposed value', () => {
        const args = { id: 'hf-llama', evidence_url: EVIDENCE, fields: { parameters: '8B', license: { name: 'Llama 3', type: 'Custom' } } };
        const result = runAgentTool('enrich_model', args, data());
        const change = buildPendingChange({ id: 'r1', tool: 'enrich_model', args, result, data: data(), client: 'Cursor', now: new Date('2026-12-14T00:00:00Z') });
        expect(change).toMatchObject({ id: 'r1', type: 'edit', kind: 'model', recordId: 'hf-llama', recordName: 'Llama 3 8B', client: 'Cursor', evidence_url: EVIDENCE, isNew: false });
        expect(change.changes).toEqual(expect.arrayContaining([
            { field: 'parameters', before: '(none)', after: '8B' },
            { field: 'license', before: 'Unknown (Custom)', after: 'Llama 3 (Custom)' },
        ]));
        expect(queuedValue(change)).toMatchObject({ status: 'queued_for_review', review_id: 'r1', would_change: expect.arrayContaining(['parameters', 'license']) });
    });

    it('marks an add as new and uses the record field names for MCP servers', () => {
        const args = { name: 'Weather', description: 'Forecasts.', website_url: 'https://weather.dev', evidence_url: EVIDENCE };
        const result = runAgentTool('add_mcp_server', args, data());
        const change = buildPendingChange({ id: 'r2', tool: 'add_mcp_server', args, result, data: data() });
        expect(change.isNew).toBe(true);
        expect(change.kind).toBe('mcp_server');
        expect(change.changes).toEqual(expect.arrayContaining([{ field: 'websiteUrl', before: '(none)', after: 'https://weather.dev' }]));
    });

    it('takes the kind of a queued validation from its arguments', () => {
        const args = { kind: 'mcp_server', id: 'io.github.acme/fs', verdict: 'corrected', evidence_url: EVIDENCE, corrections: { version: '2.0.0' } };
        const result = runAgentTool('submit_validation', args, data());
        const change = buildPendingChange({ id: 'r3', tool: 'submit_validation', args, result, data: data() });
        expect(change.kind).toBe('mcp_server');
        expect(change.changes).toEqual([{ field: 'version', before: '(none)', after: '2.0.0' }]);
    });

    it('keeps display values short', () => {
        expect(displayValue('x'.repeat(500))).toHaveLength(160);
        expect(displayValue([])).toBe('(none)');
        expect(displayValue({ url: 'https://a.b' })).toBe('https://a.b');
    });

    it('removes a record only when present', () => {
        const items = [{ id: 'a' }, { id: 'b' }];
        expect(withoutRecord(items, 'a')).toEqual([{ id: 'b' }]);
        expect(withoutRecord(items, 'z')).toBe(items);
    });
});

describe('review store', () => {
    beforeEach(() => resetReviewStoreForTests());

    const edit = (id: string) => {
        const args = { id: 'hf-llama', evidence_url: EVIDENCE, fields: { parameters: '8B' } };
        return buildPendingChange({ id, tool: 'enrich_model', args, result: runAgentTool('enrich_model', args, data()), data: data() });
    };

    it('approves through the applier and drops the change', async () => {
        const approve = vi.fn(async () => undefined);
        setReviewApplier({ approve, resolveFlag: vi.fn() });
        addPending(edit('a'));
        await approveChange('a');
        expect(approve).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
        expect(getReviewState().pending).toEqual([]);
    });

    it('keeps a change pending when it cannot apply, and rejects without applying', async () => {
        setReviewApplier({ approve: vi.fn(async () => { throw new Error('gone'); }), resolveFlag: vi.fn() });
        addPending(edit('a'));
        await expect(approveChange('a')).rejects.toThrow('gone');
        expect(getReviewState().pending).toHaveLength(1);
        rejectChange('a');
        expect(getReviewState().pending).toEqual([]);
    });

    it('waits for the bridge before approving', async () => {
        addPending(edit('a'));
        await expect(approveChange('a')).rejects.toThrow(/not ready/);
    });

    it('answers a flag and marks the validation resolved', async () => {
        const resolve = vi.fn(async () => undefined);
        setReviewApplier({ approve: vi.fn(), resolveFlag: resolve });
        const flag = { kind: 'model' as const, id: 'hf-llama', name: 'Llama 3 8B', reason: 'wrong', evidence_url: EVIDENCE };
        recordValidation({ key: 'model:hf-llama', kind: 'model', id: 'hf-llama', name: 'Llama 3 8B', verdict: 'flagged', at: 'now', evidence_url: EVIDENCE, resolved: false });
        addPending(buildFlagChange('f', flag, 'Codex'));
        await resolveFlag('f', false);
        expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ type: 'flag', reason: 'wrong' }), false);
        expect(getReviewState().validations.get('model:hf-llama')?.resolved).toBe(true);
        expect(getReviewState().pending).toEqual([]);
    });

    it('refuses new changes once the queue is full', () => {
        for (let i = 0; i < MAX_PENDING; i++) addPending({ ...edit('x'), id: `c${i}` });
        expect(() => addPending(edit('one-more'))).toThrow(/full/);
    });

    it('keeps changes added before the stored lists finished loading', async () => {
        addPending(edit('early'));
        await loadReviewStore();
        expect(getReviewState().loaded).toBe(true);
        expect(getReviewState().pending.map(c => c.id)).toEqual(['early']);
    });
});
