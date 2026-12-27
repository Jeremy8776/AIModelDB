import { afterEach, describe, expect, it, vi } from 'vitest';
import { replicateFetcher } from './replicate';

const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
afterEach(() => vi.unstubAllGlobals());

describe('replicateFetcher', () => {
    it('is off without a token', () => {
        expect(replicateFetcher.isEnabled({ dataSources: { replicate: true } })).toBe(false);
        expect(replicateFetcher.isEnabled({ dataSources: { replicate: true }, replicateApiKey: 'k' })).toBe(true);
    });

    it('follows pages with the token, but never sends it to another address', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(reply({ next: 'https://api.replicate.com/v1/models?cursor=2', results: [{ owner: 'a', name: 'one' }, { owner: 'a', name: 'secret', visibility: 'private' }] }))
            .mockResolvedValueOnce(reply({ next: 'https://evil.test/v1/models?cursor=3', results: [{ owner: 'a', name: 'two' }] }));
        vi.stubGlobal('fetch', fetchMock);
        const result = await replicateFetcher.fetch({ dataSources: { replicate: true }, replicateApiKey: ' k ' });
        expect(result.complete.map(model => model.name)).toEqual(['one', 'two']);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer k');
    });

    it('says that the list is partial at the cap, and only then', async () => {
        const rows = Array.from({ length: 1000 }, (_, i) => ({ owner: 'a', name: `m${i}` }));
        const warningsFor = async (body: object) => {
            vi.stubGlobal('fetch', vi.fn(async () => reply(body)));
            return (await replicateFetcher.fetch({ dataSources: { replicate: true }, replicateApiKey: 'k' })).warnings;
        };
        expect((await warningsFor({ results: rows, next: 'https://api.replicate.com/v1/models?cursor=2' }))?.[0]).toMatch(/more than the 1,000 models/);
        expect(await warningsFor({ results: rows, next: null })).toBeUndefined();
    });

    it('keeps the pages it has when a later one has another format', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(reply({ next: 'https://api.replicate.com/v1/models?cursor=2', results: [{ owner: 'a', name: 'one' }] }))
            .mockResolvedValueOnce(reply({ detail: 'oops' })));
        const result = await replicateFetcher.fetch({ dataSources: { replicate: true }, replicateApiKey: 'k' });
        expect(result.complete.map(model => model.name)).toEqual(['one']);
        expect(result.warnings?.[0]).toMatch(/1 of 2 requests failed/);
    });
});
