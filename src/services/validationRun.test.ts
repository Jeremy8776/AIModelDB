import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '../types';
import type { SelectedProvider } from './api/providers';
import { ProviderError } from './api/providers';
import { convertModelsToCSV } from './validation';
import { estimateCostUsd, planBatches, replyBudget } from './validationPlan';
import { AskProvider, ValidationRunOptions, runValidation } from './validationRun';

const model = (id: string): Model => ({
    id, name: id, domain: 'LLM', source: 't',
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
});
const models = (count: number) => Array.from({ length: count }, (_, i) => model(`m${i}`));
const openai: SelectedProvider = { key: 'openai', cfg: { enabled: true, apiKey: 'k' }, webSearch: false };
const ollama: SelectedProvider = { key: 'ollama', cfg: { enabled: true, model: 'qwen3' }, webSearch: false };
const reply = (batch: Model[], truncated = false) => ({ text: convertModelsToCSV(batch), truncated });

const run = (ask: AskProvider, options: Partial<ValidationRunOptions> = {}) => runValidation({
    models: models(6), provider: openai, batchSize: 2, signal: new AbortController().signal, ask,
    applyRows: async rows => [...rows.keys()].map(id => ({ modelId: id, modelName: id, field: 'parameters', oldValue: '', newValue: '7B' })),
    ...options,
});

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => { }); });

describe('planBatches', () => {
    it('keeps every record and stays under the limit of the user and of the model', () => {
        const list = models(300);
        const batches = planBatches(list, openai);
        expect(batches.flat()).toEqual(list);
        expect(Math.max(...batches.map(b => b.length))).toBeLessThanOrEqual(50);
        expect(Math.max(...planBatches(list, openai, 3).map(b => b.length))).toBe(3);
        expect(planBatches(list, ollama).length).toBeGreaterThan(batches.length);
    });

    it('asks a model with a small output limit for less', () => {
        const small: SelectedProvider = { key: 'cohere', cfg: { enabled: true, model: 'command-r-08-2024' }, webSearch: false };
        expect(replyBudget(small)).toBeLessThan(4_000);
        expect(replyBudget(small)).toBeLessThan(replyBudget(openai));
    });

    it('prices a run from the model list, and says so when it cannot', () => {
        const tokens = { input: 1_000_000, output: 1_000_000 };
        expect(estimateCostUsd(tokens, openai)).toBeCloseTo(0.6);
        expect(estimateCostUsd(tokens, ollama)).toBe(0);
        expect(estimateCostUsd(tokens, { ...openai, cfg: { ...openai.cfg, model: 'something-new' } })).toBeNull();
    });
});

describe('runValidation', () => {
    it('counts the records of a failed batch as errors, not as updated', async () => {
        let call = 0;
        const summary = await run(async batch => {
            if (++call === 2) throw new ProviderError('server', { provider: 'openai' });
            return reply(batch);
        });
        expect(summary).toMatchObject({ totalModels: 6, modelsUpdated: 4, errors: 2 });
        expect(summary.errorMessage).toContain('openai');
        expect(summary.fieldsUpdated.parameters).toBe(4);
    });

    it('stops at once when only the user can fix it', async () => {
        const ask = vi.fn(async () => { throw new ProviderError('auth', { provider: 'openai' }); });
        expect(await run(ask)).toMatchObject({ modelsUpdated: 0, errors: 6 });
        expect(ask).toHaveBeenCalledTimes(1);
    });

    it('asks again for the records a cut-off reply left out', async () => {
        const asked: string[][] = [];
        const summary = await run(async batch => {
            asked.push(batch.map(m => m.id));
            return batch.length > 1 ? reply(batch, true) : reply(batch);
        }, { models: models(3), batchSize: 3 });
        expect(asked).toEqual([['m0', 'm1', 'm2'], ['m2']]);
        expect(summary).toMatchObject({ modelsUpdated: 3, errors: 0 });
    });

    it('ignores rows for records it did not ask about', async () => {
        const applied: string[] = [];
        await run(async batch => reply([...batch, model('stranger')]), {
            models: models(1),
            applyRows: async rows => { applied.push(...rows.keys()); return []; },
        });
        expect(applied).toEqual(['m0']);
    });

    it('keeps finished batches when stopped', async () => {
        const controller = new AbortController();
        let call = 0;
        const summary = await run(async batch => {
            if (++call === 2) controller.abort();
            return reply(batch);
        }, { signal: controller.signal });
        expect(summary).toMatchObject({ cancelled: true, modelsUpdated: 2, errors: 0 });
    });
});
