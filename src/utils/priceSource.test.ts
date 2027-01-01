import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { mergeRecords } from './mergeLogic';
import { priceSourceOf, stampPrices } from './priceSource';

const price = { model: 'One', unit: '1M tokens', input: 1, output: 2, currency: 'USD', url: 'https://openrouter.ai/acme/one' };

describe('stampPrices', () => {
    it('names the source and the day on each price, and leaves a model without prices alone', () => {
        const stamped = stampPrices(model({ source: 'OpenRouter', pricing: [price] }), new Date('2027-01-01T12:00:00Z'));
        expect(stamped.pricing).toEqual([{ ...price, source: 'OpenRouter', checkedAt: '2027-01-01' }]);
        const none = model({ pricing: [] });
        expect(stampPrices(none)).toBe(none);
    });

    it('gives the stored price the new date at the next sync', () => {
        const on = (day: string) => stampPrices(model({ id: 'x', source: 'OpenRouter', pricing: [price] }), new Date(day));
        expect(mergeRecords(on('2027-01-01'), on('2027-02-01')).pricing).toEqual([{ ...price, source: 'OpenRouter', checkedAt: '2027-02-01' }]);
    });
});

describe('priceSourceOf', () => {
    it('reads an older price from its link, and makes nothing up', () => {
        expect(priceSourceOf(price)).toBe('OpenRouter');
        expect(priceSourceOf({ ...price, url: null })).toBeNull();
        expect(priceSourceOf({ ...price, source: 'Together AI' })).toBe('Together AI');
    });
});
