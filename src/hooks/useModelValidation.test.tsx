import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import type { ApiDir, Model } from '../types';
import { convertModelsToCSV } from '../services/validation';

const callProviderReply = vi.hoisted(() => vi.fn());
vi.mock('../services/api/providers', async original => ({ ...await original<object>(), callProviderReply }));
vi.mock('../services/validationRun', async original => {
    const actual = await original<typeof import('../services/validationRun')>();
    return { ...actual, runValidation: (o: Parameters<typeof actual.runValidation>[0]) => actual.runValidation({ ...o, ask: callProviderReply }) };
});
import { useModelValidation } from './useModelValidation';

const model = (id: string, over: Partial<Model> = {}): Model => ({
    id, name: id, domain: 'LLM', source: 't',
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
    ...over,
});
const apiConfig: ApiDir = { ollama: { enabled: true, model: 'qwen3' } };
const filled = (list: Model[]) => ({ text: convertModelsToCSV(list.map(m => ({ ...m, parameters: '7B', description: 'From AI' }))), truncated: false });

const setup = (initial: Model[]) => {
    let renders = 0;
    const hook = renderHook(() => {
        renders++;
        const [models, setModels] = useState(initial);
        return { models, setModels, ...useModelValidation(models, setModels, apiConfig) };
    });
    return { hook, renders: () => renders };
};

beforeEach(() => { callProviderReply.mockReset(); });

describe('useModelValidation', () => {
    it('validates with Ollama only, and saves a snapshot before the first change', async () => {
        const { hook } = setup([model('a'), model('b')]);
        callProviderReply.mockImplementation(async batch => filled(batch));
        const beforeFirstChange = vi.fn(async (list: Model[]) => {
            expect(list.every(m => !m.parameters)).toBe(true);
            return true;
        });
        await act(async () => {
            const result = await hook.result.current.validateEntireDatabase({ batchSize: 1, beforeFirstChange });
            expect(result).toMatchObject({ success: true, summary: { modelsUpdated: 2, errors: 0 } });
        });
        expect(beforeFirstChange).toHaveBeenCalledTimes(1);
        expect(hook.result.current.models.map(m => m.parameters)).toEqual(['7B', '7B']);
        expect(hook.result.current.isValidating).toBe(false);
    });

    it('changes nothing when there is no backup and the user does not want to go on', async () => {
        const { hook } = setup([model('a'), model('b')]);
        const before = hook.result.current.models;
        callProviderReply.mockImplementation(async batch => filled(batch));
        await act(async () => {
            const result = await hook.result.current.validateEntireDatabase({ batchSize: 1, beforeFirstChange: async () => false });
            expect(result).toMatchObject({ success: false, summary: { modelsUpdated: 0, cancelled: true } });
        });
        expect(callProviderReply).toHaveBeenCalledTimes(1);
        expect(hook.result.current.models).toBe(before);
    });

    it('merges into the records as they are when the answer arrives', async () => {
        const { hook } = setup([model('a'), model('deleted')]);
        let answer!: (reply: unknown) => void;
        callProviderReply.mockReturnValue(new Promise(resolve => { answer = resolve; }));
        let run!: Promise<unknown>;
        act(() => { run = hook.result.current.validateEntireDatabase(); });
        act(() => hook.result.current.setModels(prev => prev.filter(m => m.id === 'a').map(m => ({ ...m, description: 'Typed meanwhile', isFavorite: true }))));
        await act(async () => {
            answer(filled([model('a'), model('deleted')]));
            await run;
        });
        expect(hook.result.current.models).toHaveLength(1);
        expect(hook.result.current.models[0]).toMatchObject({ description: 'Typed meanwhile', isFavorite: true, parameters: '7B' });
    });

    it('reports a failure and changes nothing', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => { });
        const { hook } = setup([model('a')]);
        const before = hook.result.current.models;
        callProviderReply.mockRejectedValue(new Error('boom'));
        await act(async () => {
            expect(await hook.result.current.validateEntireDatabase()).toMatchObject({ success: false, error: 'boom' });
        });
        expect(hook.result.current.models).toBe(before);
    });

    it('has no timer that keeps rendering while idle', () => {
        vi.useFakeTimers();
        const { renders } = setup([model('a')]);
        const start = renders();
        act(() => { vi.advanceTimersByTime(5_000); });
        expect(renders()).toBe(start);
        expect(vi.getTimerCount()).toBe(0);
        vi.useRealTimers();
    });
});
