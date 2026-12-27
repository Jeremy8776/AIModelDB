import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Pricing } from '../types';
import { repairStoredModel } from './storedModelRepair';

const repaired = (pricing: unknown) => repairStoredModel(model({ pricing: pricing as Pricing[] })).pricing![0];

describe('repairStoredModel', () => {
    it('returns the same object when nothing is wrong', () => {
        const good = model({ pricing: [{ unit: '1M tokens', input: 0, output: 0, currency: 'USD' }, { unit: 'month', flat: 20, currency: 'USD' }] as Pricing[] });
        expect(repairStoredModel(good)).toBe(good);
        const none = model({ pricing: undefined });
        expect(repairStoredModel(none)).toBe(none);
    });

    it('does not turn an empty amount into 0', () => {
        expect(repaired([{ unit: 'month', flat: 20, input: null, output: null, currency: 'USD' }])).toMatchObject({ flat: 20, input: null, output: null });
        expect(repaired([{ unit: null, input: 3, output: 15, flat: null }])).toMatchObject({ input: 3, output: 15, flat: null });
    });

    it('undoes the zeros older versions wrote', () => {
        expect(repaired([{ unit: 'month', flat: 20, input: 0, output: 0, currency: 'USD' }])).toMatchObject({ flat: 20, input: null, output: null });
        const tokens = repaired([{ unit: 'month', flat: 0, input: 3, output: 15, currency: 'USD' }]);
        expect(tokens).toMatchObject({ input: 3, output: 15, flat: null });
        expect(tokens.unit).toBeUndefined();
    });

    it('is safe to run twice', () => {
        const damaged = model({
            downloads: 3, source_stats: { OpenAI: { downloads: 2 }, HuggingFace: { downloads: 1 } },
            pricing: [{ unit: 'month', flat: 0, input: 3, output: 15 }, { flat: '20' }, { unit: 'month', flat: 9, input: 0, output: 0 }] as unknown as Pricing[],
        });
        const once = repairStoredModel(damaged);
        expect(once.downloads).toBe(1);
        expect(once.pricing![1]).toMatchObject({ flat: 20, unit: 'month', currency: 'USD' });
        expect(repairStoredModel(once)).toBe(once);
    });
});
