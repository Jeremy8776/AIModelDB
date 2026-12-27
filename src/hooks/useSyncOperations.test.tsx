import { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '../types';
import type { Settings } from '../context/SettingsContext';
import type { SyncCallbacks, SyncOptions, SyncResult } from '../services/syncService';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { ModalProvider, useModal } from '../context/ModalContext';

const service = vi.hoisted(() => ({ syncAllSources: vi.fn(), syncWithLiveOptions: vi.fn() }));
vi.mock('../services/syncService', () => service);

import { useSyncOperations } from './useSyncOperations';
import { cancelModelSync } from '../services/sync/syncSession';

type Start = (options: SyncOptions, callbacks: SyncCallbacks) => Promise<SyncResult>;
const empty: SyncResult = { complete: [], flagged: [], sourceErrors: [] };

const settings = {
    dataSources: {}, apiConfig: {}, enableNSFWFiltering: true, logNSFWAttempts: false,
    ignoredModels: ['gone'], customNSFWKeywords: ['zorkblat'], aiSafetyCheck: true, systemPrompt: '',
} as unknown as Settings;

const stored = [model({ id: 'stored', name: 'Stored' })];

function mount() {
    const callbacks = {
        setIsSyncing: vi.fn(), setSyncProgress: vi.fn(), setSyncSummary: vi.fn(), addConsoleLog: vi.fn(),
        setModels: vi.fn(), mergeInModels: vi.fn(), setLastMergeStats: vi.fn(), setLastSync: vi.fn(), setPage: vi.fn(),
        setFlaggedModels: vi.fn(), setShowFlaggedModal: vi.fn(), saveSnapshot: vi.fn(async () => true), setShowSync: vi.fn(),
    };
    const { result } = renderHook(
        () => ({ sync: useSyncOperations({ models: stored, settings, callbacks }), modal: useModal() }),
        { wrapper: ({ children }: { children: ReactNode }) => <ModalProvider>{children}</ModalProvider> }
    );
    return { result, callbacks };
}

beforeEach(() => {
    vi.useFakeTimers();
    service.syncAllSources.mockReset().mockResolvedValue(empty);
    service.syncWithLiveOptions.mockReset().mockResolvedValue(empty);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    act(() => { vi.runAllTimers(); }); // releases the sync session between tests
    vi.useRealTimers();
});

describe('useSyncOperations', () => {
    it('passes the ignore list, keywords, opt-ins and stored models to both kinds of sync', async () => {
        const { result } = mount();
        await act(() => result.current.sync.syncAll());
        act(() => { vi.runAllTimers(); });
        await act(() => result.current.sync.handleLiveSync({ systemPrompt: 'p', apiConfig: {} as never }));
        for (const start of [service.syncAllSources, service.syncWithLiveOptions]) {
            expect(start).toHaveBeenCalledTimes(1);
            expect(start.mock.calls[0][0]).toMatchObject({
                ignoredModels: ['gone'], customNSFWKeywords: ['zorkblat'], aiSafetyCheck: true, aiDiscoveryEnabled: false, knownModels: stored,
            });
        }
    });

    it('does not start a second sync while one is running', async () => {
        const { result, callbacks } = mount();
        let finish: (value: SyncResult) => void = () => {};
        service.syncAllSources.mockReturnValue(new Promise(resolve => { finish = resolve; }));
        let first: Promise<void> = Promise.resolve();
        act(() => { first = result.current.sync.syncAll(); });
        await act(() => result.current.sync.syncAll());
        await act(() => result.current.sync.handleLiveSync({ systemPrompt: 'p', apiConfig: {} as never }));
        expect(service.syncAllSources).toHaveBeenCalledTimes(1);
        expect(service.syncWithLiveOptions).not.toHaveBeenCalled();
        expect(callbacks.setIsSyncing).not.toHaveBeenCalledWith(false);

        await act(async () => { finish(empty); await first; });
        act(() => { vi.runAllTimers(); });
        await act(() => result.current.sync.syncAll());
        expect(service.syncAllSources).toHaveBeenCalledTimes(2);
    });

    it('cancels through the abort signal, keeps what was merged and does not count as a sync', async () => {
        const { result, callbacks } = mount();
        service.syncAllSources.mockImplementation(((_, { abortSignal }) => new Promise(resolve => {
            abortSignal?.addEventListener('abort', () => resolve({
                ...empty, complete: [model({ id: 'x' })], flagged: [model({ id: 'bad' })], cancelled: true,
            }));
        })) as Start);
        let running: Promise<void> = Promise.resolve();
        await act(async () => { running = result.current.sync.syncAll(); });
        await act(async () => { cancelModelSync(); await running; });
        expect(callbacks.setLastSync).not.toHaveBeenCalled();
        expect(callbacks.mergeInModels).not.toHaveBeenCalled();
        // Blocked models of the finished sources can still be reviewed.
        expect(callbacks.setFlaggedModels).toHaveBeenCalledWith([expect.objectContaining({ id: 'bad' })]);
        expect(callbacks.setIsSyncing).toHaveBeenLastCalledWith(false);
    });

    it('says when no backup could be saved, and syncs without one only when the user agrees', async () => {
        const { result, callbacks } = mount();
        callbacks.saveSnapshot.mockResolvedValue(false);
        let running: Promise<void> = Promise.resolve();
        await act(async () => { running = result.current.sync.syncAll(); });
        expect(result.current.modal.confirmationToast?.title).toMatch(/backup/i);
        expect(service.syncAllSources).not.toHaveBeenCalled();
        await act(async () => { result.current.modal.confirmationToast?.onCancel?.(); await running; });
        expect(service.syncAllSources).not.toHaveBeenCalled();
        expect(callbacks.setIsSyncing).toHaveBeenLastCalledWith(false);

        await act(async () => { running = result.current.sync.syncAll(); });
        await act(async () => { result.current.modal.confirmationToast?.onConfirm(); await running; });
        expect(service.syncAllSources).toHaveBeenCalledTimes(1);
    });

    it('puts failed sources in the summary, and does not claim a sync when nothing arrived', async () => {
        const { result, callbacks } = mount();
        const sourceErrors = [{ source: 'OpenRouter', message: 'Request failed: 401' }];
        service.syncAllSources.mockResolvedValue({ ...empty, sourceErrors });
        await act(() => result.current.sync.syncAll());
        expect(callbacks.setSyncSummary).toHaveBeenLastCalledWith(expect.objectContaining({ sourceErrors }));
        expect(callbacks.setLastSync).not.toHaveBeenCalled();
    });

    it('does not merge an ignored model that slips through', async () => {
        const { result, callbacks } = mount();
        service.syncAllSources.mockImplementation((async (_, { onModelsUpdate }) => {
            onModelsUpdate?.([model({ id: 'gone', name: 'Deleted Meanwhile' })]);
            return { ...empty, complete: [model({ id: 'gone', name: 'Deleted Meanwhile' })] };
        }) as Start);
        await act(() => result.current.sync.syncAll());
        const update = callbacks.setModels.mock.calls[0][0] as (prev: Model[]) => Model[];
        expect(update(stored).map(m => m.id)).toEqual(['stored']);
        expect(callbacks.mergeInModels).toHaveBeenCalledWith([], expect.anything());
    });

    it('shows the number of models before a paid check and passes the answer on', async () => {
        const { result } = mount();
        const answers: boolean[] = [];
        service.syncAllSources.mockImplementation((async (_, { onConfirmLLMCheck }) => {
            answers.push(await onConfirmLLMCheck!(42, 1000));
            return empty;
        }) as Start);

        for (const button of ['onConfirm', 'onCancel'] as const) {
            let running: Promise<void> = Promise.resolve();
            await act(async () => { running = result.current.sync.syncAll(); });
            const dialog = result.current.modal.confirmationToast;
            expect(dialog?.type).toBe('confirm');
            await act(async () => { dialog?.[button]?.(); await running; });
            expect(result.current.modal.confirmationToast).toBeNull();
            act(() => { vi.runAllTimers(); });
        }
        expect(answers).toEqual([true, false]);
    });
});
