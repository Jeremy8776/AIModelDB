/** The bridge's write path: no snapshot, no write; a re-run after a sync never throws. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const history = vi.hoisted(() => ({
    order: [] as string[],
    snapshots: [] as { id: string }[],
    fail: false,
}));
vi.mock('../services/storage/historyStorage', () => ({
    buildMeta: () => ({ id: `snap-${history.snapshots.length + 1}` }),
    saveSnapshot: vi.fn(async (meta: { id: string }) => {
        if (history.fail) throw new Error('disk full');
        history.order.push('snapshot');
        history.snapshots.push(meta);
    }),
    getSnapshots: vi.fn(async () => history.snapshots),
    deleteSnapshot: vi.fn(),
}));
vi.mock('../services/storage/entityStorage', () => ({
    loadEntityList: vi.fn(async () => null),
    saveEntityList: vi.fn(async () => undefined),
}));

const settingsContext = vi.hoisted(() => ({ settings: { ignoredModels: ['old'] } as Record<string, unknown>, saveSettings: vi.fn() }));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => settingsContext }));

import { useMcpAgentBridge } from './useMcpAgentBridge';
import { addPending, resetReviewStoreForTests, resolveFlag } from '../services/mcp/agentReviewStore';
import { buildFlagChange } from '../services/mcp/agentReview';
import { EVIDENCE, model, server, skill } from '../services/mcp/agentFixtures.test-utils';
import { saveSnapshot } from '../services/storage/historyStorage';
import type { Model } from '../types';

type ToolCall = (call: { callId: string; name: string; args: unknown; options?: Record<string, unknown> }) => Promise<void>;

let onCall: ToolCall;
const sendToolResult = vi.fn();
const stored = [model()];

function mount() {
    const setModels = vi.fn((update: unknown) => { history.order.push('setModels'); return update; });
    renderHook(() => useMcpAgentBridge({
        models: stored, setModels, servers: [], setServers: vi.fn(), skills: [], setSkills: vi.fn(), isLoading: false, log: () => {},
    }));
    return setModels;
}

const enrich = (callId: string, tags: string[]) => onCall({
    callId, name: 'enrich_model', args: { id: 'hf-llama', fields: { tags }, evidence_url: EVIDENCE },
});

beforeEach(() => {
    resetReviewStoreForTests();
    Object.assign(history, { order: [], snapshots: [], fail: false });
    sendToolResult.mockClear();
    vi.mocked(saveSnapshot).mockClear();
    (window as unknown as { electronAPI: unknown }).electronAPI = {
        mcp: { onToolCall: (cb: ToolCall) => { onCall = cb; return () => {}; }, sendToolResult },
    };
});
afterEach(() => { delete (window as unknown as { electronAPI?: unknown }).electronAPI; });

describe('agent bridge writes', () => {
    it('saves a snapshot before the first write, and only once', async () => {
        mount();
        await enrich('1', ['a']);
        await enrich('2', ['b']);
        expect(history.order).toEqual(['snapshot', 'setModels', 'setModels']);
        expect(sendToolResult).toHaveBeenLastCalledWith(expect.objectContaining({ callId: '2', ok: true }));
    });

    it('fails the write, storing nothing, when the snapshot fails', async () => {
        history.fail = true;
        const setModels = mount();
        await enrich('1', ['a']);
        expect(setModels).not.toHaveBeenCalled();
        expect(sendToolResult).toHaveBeenCalledWith(expect.objectContaining({ callId: '1', ok: false, error: 'disk full' }));
    });

    it('takes a new snapshot when the earlier one was deleted from History', async () => {
        mount();
        await enrich('1', ['a']);
        history.snapshots = [];
        await enrich('2', ['b']);
        expect(saveSnapshot).toHaveBeenCalledTimes(2);
    });

    it('keeps the newer list when re-running after a sync fails', async () => {
        const setModels = mount();
        await enrich('1', ['a']);
        const updater = setModels.mock.calls[0][0] as (prev: Model[]) => Model[];
        const afterSync: Model[] = [model({ id: 'other' })]; // the record is gone, so the re-run throws
        expect(updater(afterSync)).toBe(afterSync);
    });
});

it('saves each list before the first change to it', async () => {
    const setServers = vi.fn();
    renderHook(() => useMcpAgentBridge({
        models: stored, setModels: vi.fn(), servers: [server()], setServers, skills: [skill()], setSkills: vi.fn(), isLoading: false, log: () => {},
    }));
    const edit = (callId: string, name: string, id: string) => onCall({ callId, name, args: { id, fields: { tags: [callId] }, evidence_url: EVIDENCE } });
    await edit('1', 'enrich_mcp_server', 'io.github.acme/fs');
    await edit('2', 'enrich_mcp_server', 'io.github.acme/fs');
    await edit('3', 'enrich_skill', 'anthropic/skills/pdf');
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
    expect(setServers).toHaveBeenCalledTimes(2);
});

describe('removing a record an agent flagged', () => {
    const flag = (id: string, kind: 'model' | 'mcp_server' | 'skill', recordId: string) =>
        addPending(buildFlagChange(id, { kind, id: recordId, name: recordId, reason: 'fake', evidence_url: EVIDENCE }));

    beforeEach(() => settingsContext.saveSettings.mockClear());

    it('adds it to the ignore list of its kind, without losing earlier ids', async () => {
        const setModels = mount();
        flag('f1', 'model', 'hf-llama');
        flag('f2', 'model', 'second');
        flag('f3', 'mcp_server', 'srv');
        await resolveFlag('f1', false);
        await resolveFlag('f2', false);
        await resolveFlag('f3', false);
        const remove = setModels.mock.calls[0][0] as (prev: Model[]) => Model[];
        expect(remove(stored)).toEqual([]);
        expect(settingsContext.saveSettings.mock.calls.map(call => call[0])).toEqual([
            { ignoredModels: ['old', 'hf-llama'] },
            { ignoredModels: ['old', 'hf-llama', 'second'] },
            { ignoredMcpServers: ['srv'] },
        ]);
    });

    it('ignores nothing when the user keeps the record', async () => {
        mount();
        flag('f1', 'model', 'hf-llama');
        await resolveFlag('f1', true);
        expect(settingsContext.saveSettings).not.toHaveBeenCalled();
    });
});
