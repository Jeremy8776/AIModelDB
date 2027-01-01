import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeRecords } from '../../../../utils/mergeLogic';
import { mapOpenRouterModel, openRouterFetcher } from './openrouter';

describe('mapOpenRouterModel licences', () => {
    it('makes no licence claim for open weights, and says closed for the rest', () => {
        const open = mapOpenRouterModel({ id: 'z-ai/glm', is_open_weight: true, hugging_face_id: 'zai-org/GLM' });
        expect(open.license.name).toBe('Unknown');
        expect(open.hosting).toMatchObject({ weights_available: true, api_available: true });
        const closed = mapOpenRouterModel({ id: 'openai/gpt', is_open_weight: false });
        expect(closed.license.name).toBe('Proprietary');
        expect(closed.hosting.weights_available).toBe(false);
    });
});

describe('mapOpenRouterModel limits, abilities and dates', () => {
    const raw = {
        id: 'acme/widget',
        supported_parameters: ['tools', 'temperature', 'reasoning', 'structured_outputs'],
        top_provider: { max_completion_tokens: 64000 },
        knowledge_cutoff: '2026-01-31',
        expiration_date: '2027-03-30',
        pricing: { prompt: '0.000003', completion: '0.000015', input_cache_read: '0.0000003', input_cache_write: '0.00000375' },
    };

    it('keeps what the model can do, its limits and its cache prices', () => {
        const model = mapOpenRouterModel(raw);
        expect(model.tags).toEqual(expect.arrayContaining(['tool-calling', 'reasoning', 'structured-output']));
        expect(model).toMatchObject({ max_output: 64000, knowledge_cutoff: '2026-01-31' });
        expect(model.retirements).toEqual([{ host: 'OpenRouter', date: '2027-03-30', url: 'https://openrouter.ai/acme/widget' }]);
        expect(model.pricing?.[0]).toMatchObject({ input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 });
    });

    it('a withdrawn date clears the stored one, and a new date replaces it', () => {
        const stored = mapOpenRouterModel(raw);
        expect(mergeRecords(stored, mapOpenRouterModel({ ...raw, expiration_date: null })).retirements).toBeUndefined();
        expect(mergeRecords(stored, mapOpenRouterModel({ ...raw, expiration_date: '2027-05-01' })).retirements?.[0].date).toBe('2027-05-01');
    });

    it('keeps the stored limits when a later answer leaves them out', () => {
        const merged = mergeRecords(mapOpenRouterModel(raw), mapOpenRouterModel({ id: 'acme/widget' }));
        expect(merged).toMatchObject({ max_output: 64000, knowledge_cutoff: '2026-01-31' });
    });
});

describe('mapOpenRouterModel', () => {
    it('maps pricing, source, provider, and release date', () => {
        const model = mapOpenRouterModel({
            id: 'anthropic/claude-sonnet-4',
            name: 'Anthropic: Claude Sonnet 4',
            created: 1717200000,
            context_length: 200000,
            architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'], tokenizer: 'Claude' },
            pricing: { prompt: '0.000003', completion: '0.000015' },
        });

        expect(model.id).toBe('openrouter:anthropic/claude-sonnet-4');
        expect(model.source).toBe('OpenRouter');
        expect(model.provider).toBe('Anthropic');
        expect(model.domain).toBe('Multimodal');
        expect(model.context_window).toBe('200000');
        expect(model.pricing?.[0]).toMatchObject({ input: 3, output: 15, unit: '1M tokens' });
        expect(model.release_date).toBe('2024-06-01');
    });

    const map = (id: string, input: string[], output: string[], pricing: Record<string, string>, tokenizer = 'Other') =>
        mapOpenRouterModel({ id, context_length: 0, architecture: { input_modalities: input, output_modalities: output, tokenizer }, pricing });
    const zero = { prompt: '0', completion: '0' };

    // Rows as the live API returned them.
    it.each([
        ['bytedance/seedance-2.6', ['text', 'image'], ['video'], 'VideoGen'],
        ['inworld/inworld-tts-2', ['text'], ['speech'], 'TTS'],
        ['openai/whisper-1', ['audio'], ['transcription'], 'ASR'],
        ['google/gemini-decision-2', ['text', 'image', 'audio'], ['decisions'], 'Decision'],
        ['cohere/embed-5-pro', ['text', 'image'], ['embeddings'], 'Embedding'],
        ['nvidia/nemotron-3.5-rerank-8b', ['text', 'image'], ['rerank'], 'Embedding'],
        ['google/gemini-2.5-flash-image', ['image', 'text'], ['image', 'text'], 'ImageGen'],
        ['openai/gpt-audio', ['text', 'audio'], ['text', 'audio'], 'Multimodal'],
    ])('maps %s to its domain', (id, input, output, domain) => {
        const model = map(id, input, output, zero);
        expect(model.domain).toBe(domain);
        expect(model.context_window).toBeNull();
    });

    it('separates a music generator and a router from chat and image models', () => {
        expect(map('google/lyria-3-pro-preview', ['text', 'image'], ['text', 'audio'], { ...zero, request: '0.08' }).domain).toBe('Audio');
        expect(map('openrouter/auto', ['text', 'image'], ['text', 'image'], { prompt: '-1', completion: '-1' }, 'Router').domain).toBe('Multimodal');
    });

    it('prices each kind of model in its own unit', () => {
        const first = (...args: Parameters<typeof map>) => map(...args).pricing?.[0];
        expect(first('inworld/inworld-tts-2', ['text'], ['speech'], { prompt: '0.00002', completion: '0' }))
            .toMatchObject({ unit: '1M characters', input: 20, output: null });
        expect(first('openai/whisper-1', ['audio'], ['transcription'], { prompt: '0.0001', completion: '0' }))
            .toMatchObject({ unit: 'minute of audio', flat: 0.006 });
        expect(first('qwen/qwen-audio-3.1-tts-next', ['text'], ['speech'], { prompt: '0.00000093', completion: '0.00000187' }))
            .toMatchObject({ unit: '1M tokens', input: 0.93, output: 1.87 });
        expect(first('amazon/rerank-v1', ['text'], ['rerank'], { ...zero, request: '0.001' })).toMatchObject({ unit: 'request', flat: 0.001 });
        expect(first('black-forest-labs/flux.2-pro', ['text'], ['image'], { ...zero, image_output: '0.00000732421875' }))
            .toMatchObject({ unit: '1M image tokens', output: 7.324219 });
    });

    it('shows free only for token-billed models, never for an unknown or variable price', () => {
        expect(map('meta/some-model:free', ['text'], ['text'], zero).pricing).toMatchObject([{ unit: '1M tokens', input: 0, output: 0 }]);
        expect(map('bytedance/seedance-2.6', ['text'], ['video'], zero).pricing).toEqual([]);
        expect(map('openrouter/auto', ['text'], ['text', 'image'], { prompt: '-1', completion: '-1' }, 'Router').pricing).toEqual([]);
        // Far above any real price per second, so the unit is not the documented one.
        expect(map('x/stt', ['audio'], ['transcription'], { prompt: '0.36', completion: '0' }).pricing).toEqual([]);
    });
});

describe('openRouterFetcher', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('asks for every output type', async () => {
        const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'a/b', name: 'A: B' }] })));
        vi.stubGlobal('fetch', fetchSpy);
        const result = await openRouterFetcher.fetch({ dataSources: { openrouter: true } });
        expect(result.complete).toHaveLength(1);
        expect(new URL(fetchSpy.mock.calls[0][0]).searchParams.get('output_modalities')).toBe('all');
    });

    it('leaves out an alias, which points at another model in the list', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'a/b', name: 'A: B' }, { id: '~a/b-latest', name: 'A: B Latest' }] }))));
        const result = await openRouterFetcher.fetch({ dataSources: { openrouter: true } });
        expect(result.complete.map(m => m.id)).toEqual(['openrouter:a/b']);
    });

    it('fails loudly instead of returning an empty list', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
        await expect(openRouterFetcher.fetch({ dataSources: { openrouter: true } })).rejects.toThrow(/server problem/);
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"x"}')));
        await expect(openRouterFetcher.fetch({ dataSources: { openrouter: true } })).rejects.toThrow(/format/);
    });
});
