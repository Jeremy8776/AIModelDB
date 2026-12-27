/** Payloads follow the examples in the Artificial Analysis V2 OpenAPI spec. Not checked with a live key. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AA_MEDIA_KINDS, fetchArtificialAnalysisIndex } from './artificial-analysis';
import { bestRowPerModel, mapAaLanguageModel, mapAaMediaModel } from './artificial-analysis-mapper';
import { commercialUseOf } from '../utils/license-utils';

const FREE_LLM = {
    id: 'cd684ea4-b475-4269-b001-d469d06d8a7a',
    name: 'GLM-5.3 (Max)',
    slug: 'glm-5-3',
    release_date: '2026-08-18',
    model_creator: { id: 'x', name: 'Z.ai', color: '#000000' },
    evaluations: {
        artificial_analysis_intelligence_index: 32,
        artificial_analysis_coding_index: null,
        artificial_analysis_legal_index: 36,
    },
    artificial_analysis_intelligence_index_cost: { total_cost: 3495.62, cost_per_task: 5.01 },
    pricing: { price_1m_input_tokens: 1.4, price_1m_output_tokens: 4.4, price_1m_cache_hit_tokens: 0.26, price_1m_cache_write_tokens: null },
    performance_v3: { mean_output_tokens_per_second: 62, mean_time_to_first_token_seconds: 3.45, mean_time_to_first_answer_token_seconds: 79.11 },
};
const PRO_LLM = {
    ...FREE_LLM,
    context_window_tokens: 200000,
    parameters: { total: 744, active: 40 },
    modalities: { input: { text: true, image: false }, output: { text: true } },
    licensing: { is_open_weights: true },
    huggingface_url: 'https://huggingface.co/zai-org/GLM-5.3',
    reasoning_model: true,
};
const FREE_IMAGE = {
    id: 'a1ee4d6f-d136-434b-bb1d-066fe5f9bf6f', name: 'GPT Image 1.5 (high)', slug: 'openai-gpt_image-1-5',
    model_creator: { id: 'y', name: 'OpenAI' }, elo: 1266, ci_95: 11,
};
const PRO_IMAGE = { ...FREE_IMAGE, rank: 1, samples: 4650, release_date: '2025-12-16', price_per_1k_images: 133, open_weights_url: null };
const IMAGE = AA_MEDIA_KINDS[0];

describe('mapAaLanguageModel', () => {
    it('maps a Free row', () => {
        const model = mapAaLanguageModel(FREE_LLM);
        expect(model).toMatchObject({
            id: `aa-${FREE_LLM.id}`, provider: 'Z.ai', domain: 'LLM', release_date: '2026-08-18',
            url: 'https://artificialanalysis.ai/models/glm-5-3', context_window: null, parameters: null, updated_at: null,
        });
        expect(model.pricing?.[0]).toMatchObject({ unit: '1M tokens', input: 1.4, output: 4.4 });
        expect(model.benchmarks?.map(b => b.name)).toEqual([
            'Intelligence Index', 'Legal Index', 'Output speed', 'Time to first token', 'Intelligence Index cost per task',
        ]);
    });

    it('adds the Pro fields, and makes no licence claim for open weights', () => {
        const model = mapAaLanguageModel(PRO_LLM);
        expect(model).toMatchObject({ parameters: '744B', context_window: '200000', hosting: { weights_available: true } });
        expect(commercialUseOf(model.license)).toBeNull();
        expect(model.repo).toBe(PRO_LLM.huggingface_url);
    });

    it('keeps the best scoring row of a model listed once per setting', () => {
        const row = (id: string, name: string, score: number | null) => mapAaLanguageModel({
            id, name, model_creator: { name: 'OpenAI' }, evaluations: { artificial_analysis_intelligence_index: score },
        });
        const kept = bestRowPerModel([
            row('1', 'GPT-6 (low)', 30), row('2', 'GPT-6 (Max)', 54), row('3', 'GPT-6 (Non-reasoning)', null), row('4', 'GPT-6 Mini (high)', 20),
        ]);
        expect(kept.map(m => m.name)).toEqual(['GPT-6 (Max)', 'GPT-6 Mini (high)']);
    });

    it('invents nothing when values are missing', () => {
        const model = mapAaLanguageModel({ id: '1', name: 'Model 2024' });
        expect(model).toMatchObject({ url: null, release_date: null, pricing: [], benchmarks: [] });
        expect(JSON.stringify(model)).not.toMatch(/undefined|NaN/);
    });

    it('keeps a price of 0 as free and null as unknown', () => {
        expect(mapAaLanguageModel({ id: '1', name: 'A', pricing: { price_1m_input_tokens: 0, price_1m_output_tokens: 0 } }).pricing?.[0]).toMatchObject({ input: 0, output: 0 });
        expect(mapAaLanguageModel({ id: '1', name: 'A', pricing: { price_1m_input_tokens: null, price_1m_output_tokens: null } }).pricing).toEqual([]);
    });
});

describe('mapAaMediaModel', () => {
    it('maps Free and Pro rows without a shared url or an invented rank', () => {
        const free = mapAaMediaModel(FREE_IMAGE, IMAGE);
        expect(free).toMatchObject({ domain: 'ImageGen', url: null, pricing: [] });
        expect(free.description).toBe('Text to image model listed by Artificial Analysis. Elo 1266 (±11).');
        const pro = mapAaMediaModel(PRO_IMAGE, IMAGE);
        expect(pro.pricing?.[0]).toMatchObject({ unit: '1K images', flat: 133 });
        expect(pro.benchmarks?.map(b => b.name)).toEqual(['Text to image Elo', 'Text to image rank']);
    });
});

describe('fetchArtificialAnalysisIndex', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    function serve(tier: string, override: (path: string) => Response | undefined = () => undefined) {
        const paths: string[] = [];
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            const path = url.replace(/^.*\/v2/, '');
            paths.push(path);
            const special = override(path);
            if (special) return special;
            const row = path.startsWith('/language') ? { ...(path.includes('/free') ? FREE_LLM : PRO_LLM), id: path, name: `Model ${path}` } : { ...FREE_IMAGE, id: path };
            return new Response(JSON.stringify({ tier, data: [row], pagination: { has_more: path.endsWith('page=1') } }));
        }));
        return paths;
    }

    it('uses only the free addresses for a Free key and follows the pages', async () => {
        const paths = serve('free');
        const result = await fetchArtificialAnalysisIndex(' key ');
        expect(paths.every(p => p.includes('/free'))).toBe(true);
        expect(paths.filter(p => p.startsWith('/language'))).toEqual(['/language/models/free?page=1', '/language/models/free?page=2']);
        expect(result.complete).toHaveLength(2 + AA_MEDIA_KINDS.length);
        expect(result.warnings).toBeUndefined();
    });

    it('uses the full addresses for a paid key', async () => {
        const paths = serve('pro');
        const result = await fetchArtificialAnalysisIndex('key');
        expect(paths.filter(p => p.includes('/free'))).toEqual(['/language/models/free?page=1']);
        expect(result.complete[0].context_window).toBe('200000');
    });

    it('stops at once when the key is rejected or the quota is spent', async () => {
        for (const status of [401, 429]) {
            const paths = serve('free', () => new Response('{"error":"API key is required"}', { status }));
            await expect(fetchArtificialAnalysisIndex('secret-key-1')).rejects.toThrow(String(status));
            expect(paths).toHaveLength(1);
        }
    });

    it('keeps the rest and warns when one list fails', async () => {
        serve('free', path => (path.includes('text-to-speech') ? new Response('', { status: 500 }) : undefined));
        const result = await fetchArtificialAnalysisIndex('key');
        expect(result.complete).toHaveLength(1 + AA_MEDIA_KINDS.length);
        expect(result.warnings).toHaveLength(1);
    });

    it('skips quietly without a key', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        await expect(fetchArtificialAnalysisIndex('  ')).resolves.toEqual({ complete: [], flagged: [] });
    });
});
