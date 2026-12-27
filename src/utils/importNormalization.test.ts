import { describe, it, expect } from 'vitest';
import { toNormalizedModel } from './importNormalization';
import { SELECTABLE_DOMAINS } from '../types';

describe('toNormalizedModel', () => {
    it('should normalize basic model fields', () => {
        const input = {
            id: 'test-1',
            name: 'Test Model',
            description: 'A test model',
        };
        const result = toNormalizedModel(input, 0);
        expect(result.id).toBe('test-1');
        expect(result.name).toBe('Test Model');
        expect(result.description).toBe('A test model');
    });

    it('should handle domain mapping correctly', () => {
        const input = { Type: 'text-to-image', name: 'Stable Diffusion' };
        const result = toNormalizedModel(input, 1);
        expect(result.domain).toBe('ImageGen');
    });

    it('should parse Excel dates correctly', () => {
        // Excel date 44197 -> 2021-01-01
        const input = { 'Release Date': 44197, name: 'Date Test' };
        const result = toNormalizedModel(input, 2);
        expect(result.release_date).toBe('2021-01-01');
    });

    it('should normalize boolean fields like commercial use', () => {
        const cases = [
            { val: 'yes', expected: true },
            { val: 'Allowed', expected: true },
            { val: 'No', expected: false },
            { val: 'Non-Commercial', expected: false },
        ];

        cases.forEach(({ val, expected }, i) => {
            const result = toNormalizedModel({ commercial: val, name: `Test ${i}` }, i);
            expect(result.license?.commercial_use).toBe(expected);
        });
    });

    it('should parse pricing correctly', () => {
        const input = { pricing: '$0.002 per 1k tokens', name: 'GPT-4' };
        const result = toNormalizedModel(input, 3);
        expect(result.pricing).toBeDefined();
        if (result.pricing && result.pricing[0]) {
            expect(result.pricing[0].input).toBe(0.002);
        }
    });

    it('should clean descriptions', () => {
        const input = { description: 'Here is a [link](http://example.com)', name: 'Desc Test' };
        const result = toNormalizedModel(input, 4);
        expect(result.description).toBe('Here is a link');
    });

    it('should preserve common spreadsheet column aliases', () => {
        const result = toNormalizedModel({
            'Model Name': 'Alias Model',
            Provider: 'Alias Labs',
            URL: 'https://example.com/model',
            Repository: 'https://github.com/alias/model',
            'Commercial Use': 'No',
        }, 5);

        expect(result.provider).toBe('Alias Labs');
        expect(result.url).toBe('https://example.com/model');
        expect(result.repo).toBe('https://github.com/alias/model');
        expect(result.license?.commercial_use).toBe(false);
    });

    it('takes the licence terms from the name when the row does not state them', () => {
        const license = (row: object) => toNormalizedModel({ name: 'M', ...row }, 0).license;
        expect(license({ License: 'MIT' })).toMatchObject({ type: 'OSI', commercial_use: true, attribution_required: true });
        expect(license({ License: 'GPL-3.0' })).toMatchObject({ type: 'Copyleft', copyleft: true });
        expect(license({ License: 'CC-BY-NC-4.0' })).toMatchObject({ type: 'Non-Commercial', commercial_use: false });
        // Names that only contain "mit" or "nc" are not MIT or non-commercial.
        expect(license({ License: 'Limited use licence' }).type).toBe('Custom');
        expect(license({ License: 'Tencent License' }).type).not.toBe('Non-Commercial');
        expect(license({ License: 'MIT', license_type: 'Custom', attribution_required: 'no' })).toMatchObject({ type: 'Custom', attribution_required: false });
    });

    it('accepts every selectable domain by name', () => {
        for (const domain of SELECTABLE_DOMAINS) {
            expect(toNormalizedModel({ name: 'M', domain }, 0).domain).toBe(domain);
            expect(toNormalizedModel({ name: 'M', domain: domain.toLowerCase() }, 0).domain).toBe(domain);
        }
    });

    it('splits tags on semicolons and commas, and reads download counts', () => {
        const result = toNormalizedModel({ name: 'M', tags: 'a;b, c', downloads: '1,234' }, 0);
        expect(result.tags).toEqual(['a', 'b', 'c']);
        expect(result.downloads).toBe(1234);
    });

    it('does not read "not allowed" or the text "false" as yes', () => {
        const result = toNormalizedModel({ name: 'M', 'Commercial Use': 'Not allowed', attribution_required: 'false', weights_available: 'no' }, 0);
        expect(result.license.commercial_use).toBe(false);
        expect(result.license.attribution_required).toBe(false);
        expect(result.hosting.weights_available).toBe(false);
    });

    it('reads a nested licence on a record that is not in the app shape', () => {
        const result = toNormalizedModel({ name: 'M', license: { name: 'MIT', commercial_use: true } }, 0);
        expect(result.license).toMatchObject({ name: 'MIT', type: 'OSI', commercial_use: true });
    });

    it('drops script URLs from spreadsheet rows', () => {
        const result = toNormalizedModel({ name: 'M', url: 'javascript:alert(1)', pricing: [{ unit: 'x', input: 1, url: 'data:x' }] }, 0);
        expect(result.url).toBeNull();
        expect(result.pricing).toEqual([{ unit: 'x', input: 1 }]);
    });

    it('keeps the calendar day of a written date', () => {
        expect(toNormalizedModel({ name: 'M', Released: '7 June 2025' }, 0).release_date).toBe('2025-06-07');
    });

    it('marks uploaded custom fields as edited so later syncs cannot overwrite them', () => {
        const result = toNormalizedModel({
            id: 'hf-custom/llama',
            name: 'Custom Llama',
            provider: 'Custom Lab',
            description: 'User curated description',
            parameters: '13B',
            'Context Window': '32768',
            license: 'MIT',
            tags: 'local, approved',
            pricing: 'Free',
            URL: 'https://example.com/custom-llama',
            Repository: 'https://github.com/example/custom-llama',
        }, 6);

        expect(result.editedFields).toEqual(expect.arrayContaining([
            'description',
            'parameters',
            'context_window',
            'license',
            'tags',
            'pricing',
            'url',
            'repo',
            'provider',
        ]));
    });
});
