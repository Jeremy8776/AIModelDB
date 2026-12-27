import { describe, expect, it } from 'vitest';
import type { Model } from '../types';
import { applyValidation, pastIsoDate } from './validationApply';

const blank: Model = {
    id: 'm', name: 'M', domain: 'LLM', source: 'HF',
    license: { name: 'Unknown', type: 'Custom', commercial_use: false, attribution_required: false, share_alike: false, copyleft: false },
    hosting: { weights_available: false, api_available: true, on_premise_friendly: false, providers: ['X'] },
};
const full = {
    id: 'm', name: 'Other name', provider: 'Acme', description: 'A model.', parameters: '7B', context_window: '128k',
    release_date: '2025-03-04', tags: 'chat; code;chat', url: 'https://acme.example/m', repo: 'https://github.com/acme/m',
    license_name: 'apache-2.0', downloads: '999', source: 'Elsewhere',
    pricing_input: '0.5', pricing_output: '1.5', pricing_currency: 'usd', pricing_unit: '1M tokens',
};

describe('applyValidation', () => {
    it('fills blank fields', () => {
        const { model, changes } = applyValidation(blank, full);
        expect(model).toMatchObject({
            provider: 'Acme', description: 'A model.', parameters: '7B', context_window: '128k', release_date: '2025-03-04',
            tags: ['chat', 'code'], url: 'https://acme.example/m', repo: 'https://github.com/acme/m',
            pricing: [{ input: 0.5, output: 1.5, flat: null, currency: 'USD', unit: '1M tokens' }],
        });
        expect(changes.map(c => c.field)).toContain('license');
        expect(changes).toContainEqual({ modelId: 'm', modelName: 'M', field: 'parameters', oldValue: undefined, newValue: '7B' });
    });

    it('never replaces a value that is there', () => {
        const current: Model = {
            ...blank, provider: 'Real', description: 'Mine', parameters: '1B', context_window: '4k', release_date: '2020-01-01',
            tags: ['a'], url: 'https://a.example', repo: 'https://b.example', pricing: [{ input: 9 }],
            license: { ...blank.license, name: 'MIT', type: 'OSI', commercial_use: true },
        };
        const result = applyValidation(current, full);
        expect(result.model).toBe(current);
        expect(result.changes).toEqual([]);
    });

    it('leaves fields the CSV does not carry, and ids, sources and counts, untouched', () => {
        const extras: Partial<Model> = {
            images: ['i.png'], links: [{ label: 'L', url: 'https://l.example' }], benchmarks: [{ name: 'B', score: 1 }],
            analytics: { a: 1 }, source_stats: { HF: { downloads: 3 } }, usage_restrictions: ['none'], isFavorite: true,
        };
        const { model } = applyValidation({ ...blank, ...extras }, { ...full, hosting: 'true', images: 'x' });
        expect(model).toMatchObject({ ...extras, id: 'm', name: 'M', source: 'HF', hosting: blank.hosting });
        expect(model.downloads).toBeUndefined();
    });

    it('respects fields the user edited, also when they were cleared', () => {
        const { model } = applyValidation({ ...blank, description: '', editedFields: ['description', 'license', 'pricing'] }, full);
        expect(model.description).toBe('');
        expect(model.license).toBe(blank.license);
        expect(model.pricing).toBeUndefined();
        expect(model.parameters).toBe('7B');
    });

    it('takes licence terms from the licence table, not from the reply', () => {
        const current = { ...blank, license: { ...blank.license, url: 'https://l.example' } };
        const { model } = applyValidation(current, { license_name: 'CC-BY-NC-4.0', license_type: 'OSI', commercial_use: 'true' });
        expect(model.license).toMatchObject({ name: 'CC-BY-NC-4.0', type: 'Non-Commercial', commercial_use: false, url: 'https://l.example' });
    });

    it('keeps the notes of an unpriced entry and all further prices', () => {
        const pricing = [{ notes: 'Free tier', url: 'https://p.example' }, { unit: 'image' }];
        const { model } = applyValidation({ ...blank, pricing }, full);
        expect(model.pricing).toHaveLength(2);
        expect(model.pricing?.[0]).toMatchObject({ notes: 'Free tier', url: 'https://p.example', input: 0.5 });
        expect(model.pricing?.[1]).toBe(pricing[1]);
    });

    it('ignores values that are not valid for their field', () => {
        const current = blank;
        expect(applyValidation(current, {
            provider: 'N/A', description: 'Unknown', parameters: 'large', context_window: 'not disclosed', release_date: 'Unknown',
            url: 'javascript:alert(1)', repo: 'file:///etc/passwd', license_name: 'unknown', tags: ' ; ', pricing_input: 'free', updated_at: '2025-02-30',
        }).model).toBe(current);
    });

    it('accepts real past days only', () => {
        const now = new Date('2026-12-27T12:00:00Z');
        expect(pastIsoDate('2026-12-27', now)).toBe('2026-12-27');
        for (const bad of ['Unknown', '2026-12-28', '2025-13-01', '2025-02-30', '04/03/2025', '2025', '']) expect(pastIsoDate(bad, now)).toBeUndefined();
    });
});
