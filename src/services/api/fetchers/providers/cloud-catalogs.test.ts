import { afterEach, describe, expect, it, vi } from 'vitest';
import { azureFetcher, mapAzureModel } from './azure';
import { bedrockFetcher, mapBedrockModel } from './bedrock';

const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
afterEach(() => vi.unstubAllGlobals());

describe('mapAzureModel', () => {
    it('names the maker, not the host, and leaves an unnamed licence unknown', () => {
        const model = mapAzureModel({
            name: 'FW-GLM-5.3', displayName: 'GLM 5.3', publisher: 'Fireworks', filterAuthor: 'Z.ai', license: 'other',
            inferenceTasks: ['chat-completion'], modelLimits: { textLimits: { inputContextWindow: 200000 }, supportedInputModalities: ['text'] },
        });
        expect(model).toMatchObject({ id: 'azure:fw-glm-5.3', name: 'GLM 5.3', provider: 'Z.ai', domain: 'LLM', context_window: '200000' });
        expect(model.license.name).toBe('Unknown');
        expect(model.hosting.api_available).toBe(true);
    });

    it('does not use the cut-off labels of OpenAI models, which are the same for different models', () => {
        const names = ['gpt-6.3-astra', 'gpt-6.2-sol'].map(name => mapAzureModel({ name, displayName: 'OpenAI gpt', publisher: 'OpenAI' }).name);
        expect(names).toEqual(['gpt-6.3-astra', 'gpt-6.2-sol']);
        expect(mapAzureModel({ name: 'claude-x', displayName: 'Claude X (gated)', publisher: 'Anthropic' }).name).toBe('Claude X');
    });

    it('reads the domain from the task and the input', () => {
        const domainOf = (name: string, inferenceTasks: string[], supportedInputModalities: string[] = []) =>
            mapAzureModel({ name, inferenceTasks, modelLimits: { supportedInputModalities } }).domain;
        expect(domainOf('acme-one', ['chat-completion'], ['text', 'image'])).toBe('Multimodal');
        expect(domainOf('acme-pic', ['text-to-image', 'image-to-image'])).toBe('ImageGen');
        expect(domainOf('acme-clip', ['video-generation'])).toBe('VideoGen');
        expect(domainOf('acme-say', ['text-to-speech', 'audio-generation'])).toBe('TTS');
    });
});

describe('azureFetcher', () => {
    it('posts the filter, follows the token, and skips retired models', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(reply({ continuationToken: 'next', summaries: [{ name: 'a', publisher: 'P' }, { name: 'old', lifecycle: 'Retired' }] }))
            .mockResolvedValueOnce(reply({ continuationToken: null, summaries: [{ name: 'b', publisher: 'P' }] }));
        vi.stubGlobal('fetch', fetchMock);
        const result = await azureFetcher.fetch({ dataSources: {} });
        expect([...result.complete, ...result.flagged].map(model => model.name).sort()).toEqual(['a', 'b']);
        const [first, second] = fetchMock.mock.calls.map(([, init]) => ({ ...init, body: JSON.parse(init.body) }));
        expect(first.method).toBe('POST');
        expect(first.body.continuationToken).toBeUndefined();
        expect(second.body).toMatchObject({ continuationToken: 'next', filters: first.body.filters });
    });

    it('leaves out a row it cannot read, and keeps the rest', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => reply({ summaries: [{ name: 'a', publisher: 'P' }, { name: 'odd', publisher: 'P', keywords: {} }, { name: 'b', publisher: 'P' }] })));
        const result = await azureFetcher.fetch({ dataSources: {} });
        expect(result.complete.map(model => model.name)).toEqual(['a', 'b']);
        expect(result.warnings).toEqual(['1 entry could not be read and was left out.']);
    });

    it('reads on after a page with only retired models', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(reply({ continuationToken: '1', summaries: [{ name: 'a', publisher: 'P' }] }))
            .mockResolvedValueOnce(reply({ continuationToken: '2', summaries: [{ name: 'old', lifecycle: 'Retired' }] }))
            .mockResolvedValueOnce(reply({ continuationToken: null, summaries: [{ name: 'b', publisher: 'P' }] })));
        const result = await azureFetcher.fetch({ dataSources: {} });
        expect(result.complete.map(model => model.name)).toEqual(['a', 'b']);
        expect(result.warnings).toBeUndefined();
    });

    it('stops when a token repeats or the pages never end, and says so', async () => {
        const same = vi.fn(async () => reply({ continuationToken: 'x', summaries: [{ name: 'a', publisher: 'P' }] }));
        vi.stubGlobal('fetch', same);
        expect((await azureFetcher.fetch({ dataSources: {} })).warnings?.[0]).toMatch(/may not be complete/);
        expect(same).toHaveBeenCalledTimes(2);

        let page = 0;
        const endless = vi.fn(async () => reply({ continuationToken: String(++page), summaries: [{ name: `m${page}`, publisher: 'P' }] }));
        vi.stubGlobal('fetch', endless);
        const result = await azureFetcher.fetch({ dataSources: {} });
        expect(endless).toHaveBeenCalledTimes(20);
        expect(result.complete).toHaveLength(20);
        expect(result.warnings?.[0]).toMatch(/may not be complete/);
    });

    it('reports a list in another format instead of finding nothing', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => reply({ models: [] })));
        await expect(azureFetcher.fetch({ dataSources: {} })).rejects.toThrow(/format/);
    });
});

describe('bedrock', () => {
    it('reads the domain from the modalities and marks an old model', () => {
        expect(mapBedrockModel({ modelId: 'acme.embed-v1', outputModalities: ['EMBEDDING'] }).domain).toBe('Embedding');
        expect(mapBedrockModel({ modelId: 'acme.pic-v1', outputModalities: ['IMAGE'] }).domain).toBe('ImageGen');
        expect(mapBedrockModel({ modelId: 'acme.chat-v1:0', modelName: 'Chat', inputModalities: ['TEXT', 'IMAGE'], outputModalities: ['TEXT'], modelLifecycle: { status: 'LEGACY' } }))
            .toMatchObject({ id: 'bedrock:acme.chat-v1:0', name: 'Chat', domain: 'Multimodal', tags: ['api', 'commercial', 'legacy'] });
    });

    it('needs a key, sends it, and drops capacity sizes of one model', async () => {
        const options = { dataSources: { 'aws-bedrock': true } };
        expect(bedrockFetcher.isEnabled(options)).toBe(false);
        expect(bedrockFetcher.isEnabled({ ...options, bedrockApiKey: 'k' })).toBe(true);
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => reply({ modelSummaries: [
            { modelId: 'acme.chat-v1:0', modelName: 'Chat', providerName: 'Acme' },
            { modelId: 'acme.chat-v1:0:48k', modelName: 'Chat', providerName: 'Acme' },
        ] }));
        vi.stubGlobal('fetch', fetchMock);
        const result = await bedrockFetcher.fetch({ ...options, bedrockApiKey: ' k ' });
        expect(result.complete).toHaveLength(1);
        expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer k' });
    });
});
