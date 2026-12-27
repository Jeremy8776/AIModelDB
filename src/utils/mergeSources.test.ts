/** One model, reported by OpenRouter, Hugging Face and Artificial Analysis, is one row that names all three. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapAaLanguageModel } from '../services/api/fetchers/artificial-analysis-mapper';
import { mapHuggingFaceModel } from '../services/api/fetchers/huggingface';
import { mapOpenRouterModel, openRouterFetcher } from '../services/api/fetchers/providers/openrouter';
import { dedupe, performMergeBatch } from './mergeLogic';

const openRouter = (id: string, name: string, hugging_face_id: string | null, output = 'text') =>
    mapOpenRouterModel({ id, name, hugging_face_id, architecture: { input_modalities: ['text'], output_modalities: [output] } });
const hub = (id: string, tags: string[] = ['text-generation']) => mapHuggingFaceModel({ id, tags });

const glm = openRouter('z-ai/glm-5.3', 'Z.ai: GLM 5.3', 'zai-org/GLM-5.3');
const glmFree = openRouter('z-ai/glm-5.3:free', 'Z.ai: GLM 5.3 (free)', 'zai-org/GLM-5.3');
const glmHub = hub('zai-org/GLM-5.3');
const glmAa = mapAaLanguageModel({ id: '1', name: 'GLM-5.3 (Max)', slug: 'glm-5-3', model_creator: { name: 'Z.ai' } });

afterEach(() => { vi.unstubAllGlobals(); });

describe('one model from several sources', () => {
    it('is one row with every source, in any order', () => {
        for (const order of [[glm, glmHub, glmAa], [glmAa, glmHub, glm], [glmHub, glmAa, glm]]) {
            const rows = dedupe(order);
            expect(rows).toHaveLength(1);
            expect(rows[0].source).toBe('ArtificialAnalysis, HuggingFace, OpenRouter');
        }
    });

    it('joins on the repository when the names differ, whatever the case', () => {
        const rows = dedupe([hub('MiniMaxAI/MiniMax-M3'), openRouter('minimax/m3', 'MiniMax: Em Three', 'MiniMaxAI/Minimax-M3')]);
        expect(rows.map(m => m.source)).toEqual(['HuggingFace, OpenRouter']);
    });

    it('does not join a base model and its instruct version on a shared name', () => {
        const rows = dedupe([hub('google/gemma-4-31B'), openRouter('google/gemma-4-31b-it', 'Google: Gemma 4 31B', 'google/gemma-4-31B-it')]);
        expect(rows).toHaveLength(2);
    });

    it('finds a merged row by the name its other source used, and without the vendor in front', () => {
        const aa = (id: string, name: string, vendor: string) => mapAaLanguageModel({ id, name, slug: id, model_creator: { name: vendor } });
        const rows = dedupe([
            hub('meta-models/Muse-Glimmer-1.5-30B'), openRouter('meta/muse-glimmer-1.5', 'Meta: Muse Glimmer 1.5', 'meta-models/Muse-Glimmer-1.5-30B'),
            openRouter('tencent/hy4-flash', 'Tencent: Hy4 flash', null),
            aa('a', 'Muse Glimmer 1.5 (Xhigh)', 'Meta'), aa('b', 'Tencent Hy4 Flash', 'Tencent'), aa('c', 'Muse Glimmer 1.5', 'Someone Else'),
        ]);
        expect(rows.map(m => m.source)).toEqual(['ArtificialAnalysis, HuggingFace, OpenRouter', 'ArtificialAnalysis, OpenRouter', 'ArtificialAnalysis']);
    });

    it('keeps a decision model a Decision model', () => {
        const [row] = dedupe([
            hub('perplexity-ai/pplx-decider-v1.2', ['text-classification']),
            openRouter('perplexity/pplx-decider-v1.2', 'Perplexity: Decider V1.2', 'perplexity-ai/pplx-decider-v1.2', 'decisions'),
        ]);
        expect(row.domain).toBe('Decision');
    });

    it('joins rows an older version stored apart, once the fresh record brings the repository', () => {
        const stored = [glmHub, { ...glm, repo: null, name: 'Z.ai: Other Label' }];
        const merged = performMergeBatch(stored, [glm], true).models;
        expect(merged).toHaveLength(2);
        expect(dedupe(merged).map(m => m.source)).toEqual(['HuggingFace, OpenRouter']);
    });

    it('gives the shared repository to the base model, not to its free variant', async () => {
        const raw = (id: string, name: string) => ({ id, name, hugging_face_id: 'zai-org/GLM-5.3' });
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [raw(glmFree.id.slice(11), glmFree.name), raw('z-ai/glm-5.3', glm.name)] }))));
        const { complete } = await openRouterFetcher.fetch({} as never);
        const rows = dedupe([glmHub, ...complete]);
        expect(rows.map(m => m.source)).toEqual(['HuggingFace, OpenRouter', 'OpenRouter']);
        expect(rows[1].name).toContain('(free)');
    });
});
