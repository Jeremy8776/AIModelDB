import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { fakeT } from '../test/fakeTranslation';
import { compareModels, compareToMarkdown } from './compareModels';

const t = fakeT as TFunction;
const terms = { commercial_use: true, attribution_required: false, share_alike: false, copyleft: false };
const priced = (input: number, output: number) => [{ unit: '1M tokens', input, output, currency: 'USD' as const }];
const a = model({ id: 'a', name: 'org/A|1', domain: 'LLM', context_window: '128K', parameters: null, downloads: 0, license: { ...terms, name: 'Unknown', type: 'Custom' }, pricing: priced(3, 15), benchmarks: [{ name: 'GPQA', score: 50, unit: '%' }] });
const b = model({ id: 'b', name: 'B', domain: 'LLM', context_window: '1M', parameters: null, downloads: 0, license: { ...terms, name: 'MIT', type: 'OSI' }, pricing: priced(1, 15), benchmarks: [{ name: 'GPQA', score: 60, unit: '%' }, { name: 'Latency', score: 2, unit: 'ms' }] });

const groups = compareModels([a, b], { t, currency: 'USD' });
const row = (id: string) => groups.flatMap(group => group.rows).find(entry => entry.id === id);
const best = (id: string) => row(id)?.cells.map(cell => cell.isBest);

describe('compareModels', () => {
    it('marks the cheapest price, the longest context and the highest score', () => {
        expect([best('input'), best('context'), best('score:GPQA')]).toEqual([[false, true], [false, true], [false, true]]);
    });
    it('marks nothing when values are equal, alone, or not plainly better', () => {
        expect(best('output')).toEqual([false, false]);
        expect(best('score:Latency')).toEqual([false, false]);
    });
    it('leaves out a row without values, and never turns "not known" into "No"', () => {
        expect(row('parameters')).toBeUndefined();
        expect(row('downloads')).toBeUndefined();
        expect(row('commercial')?.cells.map(cell => cell.text)).toEqual(['—', 'common.yes']);
    });
    it('copies as Markdown with the best value in bold', () => {
        const markdown = compareToMarkdown([a, b], groups);
        expect(markdown.split('\n')[0]).toBe('|  | A\\|1 | B |');
        expect(markdown).toMatch(/\| 128K \| \*\*1M\*\* \|/);
    });
    it('keeps a backslash before a pipe inside its cell', () => {
        const odd = model({ ...a, name: 'C\\|2' });
        const markdown = compareToMarkdown([odd, b], compareModels([odd, b], { t, currency: 'USD' }));
        expect(markdown.split('\n')[0]).toBe('|  | C\\\\\\|2 | B |');
    });
});
