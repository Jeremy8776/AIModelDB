import { describe, it, expect } from 'vitest';
import { groupPricingByType } from './pricing';

describe('groupPricingByType', () => {
    it('puts each entry in exactly one group and keeps order', () => {
        const tokens = { input: 3, output: 15 };
        const flatApi = { flat: 2, unit: 'per 1M tokens' };
        const monthly = { flat: 20, unit: 'month' };
        const variable = { unit: 'License' };
        const groups = groupPricingByType([tokens, monthly, variable, flatApi]);
        expect(groups.apiPricing).toEqual([tokens, flatApi]);
        expect(groups.subPricing).toEqual([monthly]);
        expect(groups.otherPricing).toEqual([variable]);
    });

    it('returns empty groups for missing pricing', () => {
        expect(groupPricingByType(undefined)).toEqual({ apiPricing: [], subPricing: [], otherPricing: [] });
    });
});
