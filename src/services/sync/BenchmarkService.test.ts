import { describe, expect, it } from 'vitest';
import type { Model } from '../../types';
import type { ModelScores } from '../api/fetchers/benchmarks';
import { UNKNOWN_LICENSE } from '../api/utils/license-utils';
import { applyScores } from './BenchmarkService';

const model = (id: string, name: string, over: Partial<Model> = {}): Model => ({
    id, name, provider: 'OpenAI', domain: 'LLM', source: 'OpenRouter', license: UNKNOWN_LICENSE,
    hosting: { weights_available: false, api_available: true, on_premise_friendly: false }, ...over,
});
const score = (name: string, value: number, over: Partial<ModelScores> = {}): ModelScores => ({
    name, provider: 'openai', domain: 'LLM', benchmarks: [{ name: 'Arena Text', score: value }], ...over,
});

describe('applyScores', () => {
    it('adds a score to a known model and never adds a model', () => {
        const { changed, matched } = applyScores([score('GPT-6.3 Astra (Max)', 1548), score('Nobody Has This', 1)], [model('a', 'OpenAI: GPT-6.3 Astra')], []);
        expect(matched).toBe(1);
        expect(changed.map(m => m.id)).toEqual(['a']);
        expect(changed[0].benchmarks).toEqual([{ name: 'Arena Text', score: 1548 }]);
    });

    it('prefers the model from this sync, and falls back to the stored one', () => {
        const fresh = model('a', 'GPT-6.3 Astra', { description: 'new' });
        const stored = [model('a', 'GPT-6.3 Astra', { description: 'old' }), model('b', 'GPT-7 Nova')];
        const { changed } = applyScores([score('GPT-6.3 Astra', 1), score('GPT-7 Nova', 2)], [fresh], stored);
        expect(changed.map(m => [m.id, m.description])).toEqual([['a', 'new'], ['b', undefined]]);
    });

    it('keeps other scores, and returns nothing when nothing changed or the user edited them', () => {
        const other = { name: 'MMLU', score: 90 };
        const known = model('a', 'GPT-6.3 Astra', { benchmarks: [other, { name: 'Arena Text', score: 1 }] });
        expect(applyScores([score('GPT-6.3 Astra', 2)], [known], []).changed[0].benchmarks).toEqual([other, { name: 'Arena Text', score: 2 }]);
        expect(applyScores([score('GPT-6.3 Astra', 1)], [known], []).changed).toEqual([]);
        expect(applyScores([score('GPT-6.3 Astra', 2)], [{ ...known, editedFields: ['benchmarks'] }], []).changed).toEqual([]);
    });

    it('matches a repository id exactly, not by name', () => {
        const url = 'https://huggingface.co/meta-llama/Llama-3-8B';
        const base = model('meta-llama/Llama-3-8B', 'meta-llama/Llama-3-8B', { provider: 'meta-llama', source: 'HuggingFace', url, repo: url });
        const tune = score('someone/Llama-3-8B', 1, { provider: 'meta-llama', hubId: 'someone/Llama-3-8B' });
        expect(applyScores([tune], [base], []).matched).toBe(0);
        expect(applyScores([{ ...tune, hubId: 'meta-llama/Llama-3-8B' }], [base], []).matched).toBe(1);
    });
});
