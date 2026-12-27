/** What every key-gated provider does without a key, with a bad key, and with several models. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '../../../sync/SyncTypes';
import { anthropicFetcher } from './anthropic';
import { cohereFetcher } from './cohere';
import { geminiFetcher } from './gemini';
import { mistralFetcher } from './mistral';
import { groqFetcher } from './openai-compat-providers';

const KEY = 'test-key-do-not-show-123456';
const PROVIDERS: [string, Fetcher, unknown][] = [
    ['anthropic', anthropicFetcher, { data: [{ id: 'claude-a' }, { id: 'claude-b' }] }],
    ['cohere', cohereFetcher, { models: [{ name: 'command-a' }, { name: 'command-b' }] }],
    ['mistral', mistralFetcher, { data: [{ id: 'mistral-a' }, { id: 'mistral-b' }] }],
    ['google', geminiFetcher, { models: [{ name: 'models/gemini-a' }, { name: 'models/gemini-b' }] }],
    ['groq', groqFetcher, { data: [{ id: 'llama-a' }, { id: 'llama-b' }] }],
];
const withKey = (key: string) => ({ dataSources: {}, apiConfig: { [key]: { enabled: true, apiKey: KEY } } });

describe.each(PROVIDERS)('%s results', (configKey, fetcher, body) => {
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    it('skips quietly without a key', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        await expect(fetcher.fetch({ dataSources: {} })).resolves.toEqual({ complete: [], flagged: [] });
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('throws when the key is rejected, without showing the key', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`bad key ${KEY}`, { status: 401 })));
        const err = await fetcher.fetch(withKey(configKey)).catch(e => e);
        expect(err).toBeInstanceOf(Error);
        expect(err.message).toMatch(/rejected the API key/);
        expect(err.message).not.toContain(KEY);
    });

    it('never gives two models the same url', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify(body))));
        const { complete } = await fetcher.fetch(withKey(configKey));
        expect(complete).toHaveLength(2);
        const urls = complete.map(m => m.url).filter(Boolean);
        expect(new Set(urls).size).toBe(urls.length);
    });
});

describe('geminiFetcher paging', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('keeps the first page and warns when the second fails', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'models/a' }], nextPageToken: 'x' })))
            .mockResolvedValueOnce(new Response('', { status: 500 })));
        const result = await geminiFetcher.fetch(withKey('google'));
        expect(result.complete).toHaveLength(1);
        expect(result.warnings?.[0]).toMatch(/1 of 2 requests failed/);
    });
});
