import { describe, expect, it } from 'vitest';
import { model } from '../../../mcp/agentFixtures.test-utils';
import { mergeRecords } from '../../../../utils/mergeLogic';
import { mainApiPrice } from '../../../../utils/priceFormat';
import { mapModelsDev, ModelsDevModel, ModelsDevOffer } from './models-dev';

const raw = (id: string, over: Partial<ModelsDevModel> = {}): ModelsDevModel => ({
    id, name: id.split('/')[1], description: 'd', release_date: '2026-01-02', open_weights: false,
    modalities: { input: ['text'], output: ['text'] }, limit: { context: 200000, output: 64000 }, ...over,
});
const offer = (id: string, canonical: string, over: Partial<ModelsDevOffer> = {}): ModelsDevOffer => ({ id, canonical_model_id: canonical, cost: { input: 5, output: 25 }, ...over });
const block = (name: string, offers: ModelsDevOffer[]) => ({ name, models: Object.fromEntries(offers.map(o => [o.id, o])) });
const map = (models: ModelsDevModel[], providers = {}) => Object.fromEntries(mapModelsDev(Object.fromEntries(models.map(m => [m.id, m])), providers).map(m => [m.id.slice('models.dev:'.length), m]));

describe('mapModelsDev', () => {
    it('takes the price from the maker only, never from a host', () => {
        const got = map([raw('anthropic/claude', { name: 'Claude (latest)', tool_call: true, knowledge: '2025-05' }), raw('acme/solo')], {
            host: block('Host', [offer('claude', 'anthropic/claude', { cost: { input: 1, output: 1 } }), offer('solo', 'acme/solo')]),
            anthropic: block('Anthropic', [offer('claude', 'anthropic/claude', { status: 'deprecated', cost: { input: 5, output: 25, cache_read: 0.5, tiers: [{ input: 10, output: 30, tier: { type: 'context', size: 272000 } }] } })]),
        });
        expect(got['anthropic/claude']).toMatchObject({
            name: 'Claude', provider: 'Anthropic', context_window: '200000', max_output: 64000, knowledge_cutoff: '2025-05',
            pricing: [{ input: 5, output: 25, cacheRead: 0.5, byMaker: true, source: 'models.dev', notes: 'Above 272K tokens: $10 input, $30 output' }],
        });
        expect(got['anthropic/claude'].tags).toEqual(['api', 'tool-calling', 'deprecated']);
        expect(got['acme/solo']).toMatchObject({ provider: 'acme', pricing: [], hosting: { api_available: false } });
    });

    it('knows makers with another API id, and takes the plain entry before a regional copy', () => {
        const got = map([raw('amazon/nova'), raw('zhipuai/glm')], {
            'amazon-bedrock': block('Amazon Bedrock', [offer('eu.amazon.nova', 'amazon/nova', { cost: { input: 9, output: 9 } }), offer('amazon.nova', 'amazon/nova')]),
            zhipuai: block('Zhipu AI', [offer('glm', 'zhipuai/glm', { cost: { input: 0.29879, output: 1 } })]),
            zai: block('Z.AI', [offer('glm', 'zhipuai/glm')]),
        });
        expect(got['amazon/nova']).toMatchObject({ provider: 'Amazon', pricing: [{ input: 5 }] });
        expect(got['zhipuai/glm']).toMatchObject({ provider: 'Z.ai', pricing: [{ input: 5 }] });
    });

    it('never calls a model free, and gives a shared repository to the plain model', () => {
        const weights = [{ url: 'https://huggingface.co/MiniMaxAI/M2.5' }];
        const got = map([raw('minimax/m2.5-highspeed', { open_weights: true, weights }), raw('minimax/m2.5', { open_weights: true, weights, license: 'MIT' })], {
            minimax: block('MiniMax (minimax.io)', [offer('m2.5', 'minimax/m2.5', { cost: { input: 0, output: 0 } })]),
        });
        expect(got['minimax/m2.5']).toMatchObject({ provider: 'MiniMax', repo: weights[0].url, pricing: [], license: { name: 'MIT' } });
        expect(got['minimax/m2.5-highspeed'].repo).toBeNull();
    });

    it.each([
        ['speech', { type: 'speech' }, 'TTS'], ['music', { modalities: { input: ['text'], output: ['text', 'audio'] } }, 'Audio'],
        ['video', { modalities: { input: ['text'], output: ['video', 'audio'] }, tool_call: true }, 'VideoGen'], ['chat', {}, 'LLM'],
    ])('files a %s model', (_kind, over, domain) => {
        expect(map([raw('a/x', over)])['a/x'].domain).toBe(domain);
    });
});

describe('merging models.dev', () => {
    const incoming = () => map([raw('meta/llama', { description: 'A much longer description than the stored one', knowledge: '2025-05-01' })], { meta: block('Meta', [offer('llama', 'meta/llama')]) })['meta/llama'];

    it('fills blanks, keeps known facts, and makes the price of the maker the headline', () => {
        const stored = model({ description: 'own', context_window: '128000', pricing: [{ unit: '1M tokens', input: 0.1, output: 0.2, currency: 'USD', source: 'OpenRouter' }], license: { ...model().license, name: 'Llama 3' } });
        const merged = mergeRecords(stored, incoming());
        expect(merged).toMatchObject({ description: 'own', context_window: '128000', max_output: 64000, knowledge_cutoff: '2025-05-01', license: { name: 'Llama 3' }, source: 'huggingface, models.dev' });
        expect(merged.pricing).toHaveLength(2);
        expect(mainApiPrice(merged)?.input).toBe(5);
    });

    it('brings its own records up to date', () => {
        expect(mergeRecords({ ...incoming(), context_window: '1' }, incoming()).context_window).toBe('200000');
    });
});
