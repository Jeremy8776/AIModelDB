import { describe, expect, it } from 'vitest';
import type { Pricing } from '../types';
import { mergePricing } from './pricingMerge';

const entry = (fields: Partial<Pricing>): Pricing => ({ model: 'M', unit: '1M tokens', currency: 'USD', url: 'https://a.example', ...fields } as Pricing);

describe('mergePricing', () => {
    it('replaces the old price of the same model, unit, currency and source', () => {
        const next = entry({ input: 2, output: 8, notes: 'Blended $3.50' });
        expect(mergePricing([entry({ input: 3, output: 15, notes: 'Blended $6.00' })], [next])).toEqual([next]);
    });

    it('keeps prices of another source, unit or currency', () => {
        const mine = entry({ input: 3 });
        for (const other of [{ url: 'https://b.example' }, { unit: '1K tokens' }, { currency: 'EUR' }, { model: 'N' }]) {
            expect(mergePricing([mine], [entry({ input: 2, ...other })])).toHaveLength(2);
        }
    });

    it('keeps two plans of one source and drops exact repeats', () => {
        const plus = entry({ flat: 20, unit: 'month', notes: 'Plus' });
        const pro = entry({ flat: 200, unit: 'month', notes: 'Pro' });
        expect(mergePricing([plus, pro], [plus, { ...plus }, pro])).toEqual([plus, pro]);
    });

    it('does not grow when the same sync runs again', () => {
        const once = mergePricing([], [entry({ input: 3 })]);
        expect(mergePricing(once, [entry({ input: 3 })])).toEqual(once);
        expect(mergePricing(undefined, null)).toEqual([]);
    });
});
