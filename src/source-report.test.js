/** The rules of `npm run check:sources`. */
import { describe, expect, it } from 'vitest';
import { filledFields, problemsOf } from '../scripts/source-report.mjs';

const before = { count: 100, fields: ['context_window', 'name'] };

describe('problemsOf', () => {
    it('is red for a failure, for nothing at all, and for a loss of more than 30%', () => {
        expect(problemsOf({ error: 'down', count: 0, fields: [] }, before)).toEqual(['down']);
        expect(problemsOf({ count: 0, fields: [] }, undefined)).toEqual(['no records']);
        expect(problemsOf({ count: 69, fields: before.fields }, before)).toEqual(['69 records, was 100']);
        expect(problemsOf({ count: 70, fields: before.fields }, before)).toEqual([]);
    });

    it('is red when a field became empty on every record', () => {
        expect(problemsOf({ count: 100, fields: ['name'] }, before)).toEqual(['now empty on every record: context_window']);
    });

    it('accepts any count of a source that changes each time, except none', () => {
        expect(problemsOf({ count: 3, fields: before.fields }, before, { varies: true })).toEqual([]);
        expect(problemsOf({ count: 0, fields: [] }, before, { varies: true })).toEqual(['no records']);
    });
});

describe('filledFields', () => {
    it('names what at least one record has, and sees zeros, empty lists and an unknown licence as empty', () => {
        expect(filledFields([
            { id: 'a', downloads: 0, tags: [], license: { name: 'Unknown', type: 'Custom' }, hosting: { api_available: false }, _meta: { x: 1 } },
            { id: 'b', downloads: 0, tags: ['x'], license: { name: 'Unknown' }, parameters: null },
        ])).toEqual(['id', 'tags']);
        expect(filledFields([{ license: { name: 'MIT' } }])).toEqual(['license']);
    });
});
