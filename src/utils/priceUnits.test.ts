import { describe, expect, it } from 'vitest';
import { parsePriceUnit } from './priceUnits';

describe('parsePriceUnit', () => {
    it.each([
        ['1M tokens', 1], ['per 1M input tokens', 1], ['MTok', 1], ['per million tokens', 1], ['tokens', 1], [undefined, 1], ['', 1],
        ['1K tokens', 1000], ['1,000 tokens', 1000], ['per thousand tokens', 1000], ['100k tokens', 10],
        ['token', 1_000_000], ['per token', 1_000_000],
    ])('%s gives a factor of %d to reach 1M tokens', (unit, factor) => {
        expect(parsePriceUnit(unit)).toMatchObject({ kind: 'token', perMillion: factor });
    });

    it.each([
        ['month', 'subscription'], ['year', 'subscription'], ['image', 'usage'], ['1K requests', 'usage'], ['License', 'other'],
    ])('%s is %s, not a token price', (unit, kind) => {
        expect(parsePriceUnit(unit).kind).toBe(kind);
    });
});
