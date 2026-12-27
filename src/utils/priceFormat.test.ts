import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { Pricing } from '../types';
import { formatPrice, mainApiPrice, mainSubscription, priceSortValue, readPrice } from './priceFormat';

let t: TFunction;
beforeAll(async () => { t = await i18next.createInstance().init({ lng: 'en', interpolation: { escapeValue: false } }); });

const show = (pricing: Pricing) => formatPrice(readPrice(pricing, 'USD')!, 'USD', t);
const p = (fields: Partial<Pricing>): Pricing => ({ currency: 'USD', ...fields } as Pricing);

describe('formatPrice', () => {
    it('labels a blended price as blended and always names the unit', () => {
        expect(show(p({ input: 3, output: 15, unit: '1M tokens' }))).toEqual({
            short: '$6.00/1M blended', amounts: '$3.00 input / $15.00 output', unit: 'per 1M tokens',
        });
        expect(show(p({ input: 3, unit: '1M tokens' })).short).toBe('$3.00/1M input');
    });

    it('believes the unit, not the size of the number', () => {
        // Half a cent per 1M tokens used to be multiplied by a million.
        expect(readPrice(p({ input: 0.005, output: 0.005, unit: '1M tokens' }), 'USD')?.blended).toBeCloseTo(0.005);
        expect(readPrice(p({ input: 0.003, output: 0.015, unit: '1K tokens' }), 'USD')?.blended).toBeCloseTo(6);
        expect(readPrice(p({ input: 0.000003, output: 0.000015, unit: 'token' }), 'USD')?.blended).toBeCloseTo(6);
    });

    it('keeps plans and per-use prices apart', () => {
        expect(show(p({ flat: 20, unit: 'month' })).short).toBe('$20.00/mo');
        expect(show(p({ flat: 200, unit: 'year' })).short).toBe('$200.00/yr');
        expect(show(p({ flat: 0.04, unit: 'image' })).short).toMatch(/\/image$/);
    });

    it('has nothing to show for an entry without amounts', () => {
        expect(readPrice(p({ unit: 'month' }), 'USD')).toBeNull();
    });
});

describe('the price that stands for a model', () => {
    const plan = p({ flat: 20, unit: 'month' });
    const tokens = p({ input: 1, output: 5, unit: '1M tokens' });
    const image = p({ flat: 0.04, unit: 'image' });

    it('prefers the token price and finds the plan separately', () => {
        const model = { pricing: [plan, image, tokens] };
        expect(mainApiPrice(model)).toBe(tokens);
        expect(mainSubscription(model)).toBe(plan);
    });

    it('sorts on the blended token price only', () => {
        expect(priceSortValue({ pricing: [plan, tokens] })).toBe(2);
        expect(priceSortValue({ pricing: [plan] })).toBeNull();
        expect(priceSortValue({ pricing: [image] })).toBeNull();
        expect(priceSortValue({ pricing: undefined })).toBeNull();
    });
});
