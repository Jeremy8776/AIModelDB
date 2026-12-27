import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackParts } from '../../utils/source-result';
import { readDatasetRows } from './hf-dataset';
import { liveBenchModelName, mapLiveBench } from './livebench';
import { mapArenaRows } from './lmarena';
import { mapMtebRows } from './mteb';
import { mapOpenLlmRows } from './open-llm-leaderboard';

afterEach(() => vi.unstubAllGlobals());

describe('mapArenaRows', () => {
    it('keeps the best rating of a model over its reasoning settings', () => {
        const scores = mapArenaRows([
            { model_name: 'GPT-6 (High)', organization: 'openai', rating: 1500.4, category: 'overall' },
            { model_name: 'GPT-6 (Max)', organization: 'openai', rating: 1547.5, category: 'overall' },
            { model_name: 'GPT-6 (Max)', organization: 'openai', rating: 1900, category: 'coding' },
            { model_name: 'No rating', rating: null },
        ], 'Arena Text', 'LLM');
        expect(scores).toHaveLength(1);
        expect(scores[0].benchmarks).toEqual([{ name: 'Arena Text', score: 1548, unit: 'elo', source: 'LMArena' }]);
    });
});

describe('mapOpenLlmRows', () => {
    it('keeps the best row of a repository and leaves flagged ones out', () => {
        const scores = mapOpenLlmRows([
            { fullname: 'acme/one', 'Average ⬆️': 10, IFEval: 20 },
            { fullname: 'acme/one', 'Average ⬆️': 12.34, IFEval: 22 },
            { fullname: 'acme/cheat', 'Average ⬆️': 99, Flagged: true },
        ]);
        expect(scores).toHaveLength(1);
        expect(scores[0].hubId).toBe('acme/one');
        expect(scores[0].benchmarks.map(b => b.score)).toEqual([12.3, 22]);
    });
});

describe('mapMtebRows', () => {
    it('keeps the best public score per task, without tasks the model was trained on', () => {
        const row = { task_name: 'SciFact', model_name: 'acme/embed', is_public: true, trained_on: false };
        const scores = mapMtebRows([
            { ...row, score: 0.71 }, { ...row, score: 0.7434 },
            { ...row, score: 0.99, experiments: '{"dim":64}' },
            { ...row, task_name: 'STSBenchmark', score: 0.95, trained_on: true },
            { ...row, task_name: 'SomethingElse', score: 0.9 },
            { ...row, model_name: 'no-owner', score: 0.9 },
        ]);
        expect(scores).toHaveLength(1);
        expect(scores[0]).toMatchObject({ hubId: 'acme/embed', benchmarks: [{ name: 'MTEB SciFact (retrieval)', score: 74.3, unit: '%', source: 'MTEB' }] });
    });
});

describe('LiveBench', () => {
    it('drops dates and settings from a name, but not a "max" that belongs to it', () => {
        expect(liveBenchModelName('claude-opus-4-5-20251101-thinking-64k-high-effort')).toBe('claude-opus-4-5');
        expect(liveBenchModelName('gpt-5.4-mini-xhigh')).toBe('gpt-5.4-mini');
        expect(liveBenchModelName('qwen3-max')).toBe('qwen3-max');
        expect(liveBenchModelName('deepseek-v4-flash')).toBe('deepseek-v4-flash');
    });

    it('averages tasks per category, and gives no overall score when a task is missing', () => {
        const categories = { Coding: ['a', 'b'], Language: ['c'] };
        const [whole, part] = mapLiveBench('model,a,b,c\r\ngpt-6-high,80,90,55\r\ngrok-9,70,,60\r\n', categories);
        expect(whole).toMatchObject({ name: 'gpt-6', provider: 'openai' });
        expect(whole.benchmarks.map(b => [b.name, b.score])).toEqual([['LiveBench overall', 70], ['LiveBench Coding', 85], ['LiveBench Language', 55]]);
        expect(part.benchmarks.map(b => b.name)).toEqual(['LiveBench Language']);
    });
});

describe('readDatasetRows', () => {
    it('reads every page', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            const offset = Number(new URL(url).searchParams.get('offset'));
            return new Response(JSON.stringify({ num_rows_total: 250, rows: [{ row: { offset } }] }));
        }));
        const rows = await readDatasetRows<{ offset: number }>({ dataset: 'a/b', config: 'c', split: 's' }, trackParts());
        expect(rows.map(row => row.offset)).toEqual([0, 100, 200]);
    });
});
