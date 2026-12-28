import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSourceJson, fetchSourcePage, isAbortError, nextFromLinkHeader, sleep, SourceHttpError, withStallRetry } from './source-http';
import { requireList, skipWithoutKey, toSyncResult, trackParts } from './source-result';
import type { Model } from '../../../types';

const URL_A = 'https://api.example.com/v1/models';
const SECRET = 'sk-very-secret-value-123456';

function stubElectron(proxyRequest: ReturnType<typeof vi.fn>, proxyCancel = vi.fn()) {
    window.electronAPI = { isElectron: true, proxyRequest, proxyCancel } as unknown as Window['electronAPI'];
    return { proxyRequest, proxyCancel };
}

afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as { electronAPI?: unknown }).electronAPI;
});

describe('fetchSourcePage', () => {
    it('uses the Electron proxy and passes the next page on', async () => {
        const { proxyRequest } = stubElectron(vi.fn().mockResolvedValue({ success: true, data: '[1]', nextUrl: `${URL_A}?cursor=2` }));
        await expect(fetchSourcePage(URL_A)).resolves.toEqual({ data: [1], nextUrl: `${URL_A}?cursor=2` });
        expect(proxyRequest.mock.calls[0][0]).toMatchObject({ method: 'GET', url: URL_A });
    });

    it('reads the Link header in a browser, and only for the same host', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]', { headers: { link: `<${URL_A}?cursor=2>; rel="next"` } })));
        expect((await fetchSourcePage(URL_A)).nextUrl).toBe(`${URL_A}?cursor=2`);
        expect(nextFromLinkHeader('<https://evil.example/x>; rel="next"', URL_A)).toBeUndefined();
        expect(nextFromLinkHeader(`<${URL_A}?p=0>; rel="prev", <${URL_A}?p=2>; rel="next"`, URL_A)).toBe(`${URL_A}?p=2`);
    });

    it.each([
        [401, {}, /rejected the API key \(401\)/],
        [429, { retryAfter: 90 }, /limiting requests \(429\)\. Try again in 90 s/],
        [451, {}, /not available in your region/],
        [410, {}, /no longer has this address/],
        [503, {}, /server problem/],
    ])('turns status %i into a plain message without the key or the body', async (status, extra, expected) => {
        stubElectron(vi.fn().mockResolvedValue({ success: false, status, error: `Request failed: ${status}`, errorBody: `bad key ${SECRET}`, ...extra }));
        const err: SourceHttpError = await fetchSourceJson<never>(URL_A, { headers: { 'x-api-key': SECRET } }).catch(e => e);
        expect(err).toBeInstanceOf(SourceHttpError);
        expect(err.message).toMatch(expected);
        expect(err.message).not.toContain(SECRET);
        expect(err.status).toBe(status);
    });

    it('does not quote the body when the answer is not JSON', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`<html>${SECRET}`)));
        await expect(fetchSourceJson(URL_A)).rejects.toThrow('api.example.com did not answer with valid JSON.');
    });

    it('stops the Electron request when the user cancels', async () => {
        const { proxyRequest, proxyCancel } = stubElectron(vi.fn(() => new Promise(() => { /* never */ })));
        const controller = new AbortController();
        const pending = fetchSourceJson(URL_A, { signal: controller.signal }).catch(e => e);
        await Promise.resolve();
        controller.abort();
        expect(isAbortError(await pending)).toBe(true);
        expect(proxyCancel).toHaveBeenCalledWith(proxyRequest.mock.calls[0][0].requestId);
    });

    it('sleep ends at once on cancel', async () => {
        const controller = new AbortController();
        const pending = sleep(60_000, controller.signal).catch(e => e);
        controller.abort();
        expect(isAbortError(await pending)).toBe(true);
    });
});

describe('withStallRetry', () => {
    /** Never answers, and stops when its signal does, like a real request. */
    const stall = (signal: AbortSignal) => new Promise<string>((_, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')), { once: true });
    });

    it('asks again when a request hangs, and gives up after the last try', async () => {
        const once = vi.fn().mockImplementationOnce(stall).mockResolvedValueOnce('ok');
        expect(await withStallRetry(once, 'h.test', undefined, 5)).toBe('ok');
        const never = vi.fn(stall);
        await expect(withStallRetry(never, 'h.test', undefined, 5)).rejects.toThrow('h.test did not answer in time.');
        expect(never).toHaveBeenCalledTimes(3);
    });

    it('does not repeat a real error or a cancel', async () => {
        const broken = vi.fn().mockRejectedValue(new Error('down'));
        await expect(withStallRetry(broken, 'h.test')).rejects.toThrow('down');
        expect(broken).toHaveBeenCalledOnce();
        const controller = new AbortController();
        const run = vi.fn(stall);
        const pending = withStallRetry(run, 'h.test', controller.signal).catch(e => e);
        controller.abort();
        expect(isAbortError(await pending)).toBe(true);
        expect(run).toHaveBeenCalledOnce();
    });
});

describe('source results', () => {
    const model = { id: 'a', name: 'A', provider: 'P', domain: 'LLM', source: 'S' } as Model;

    it('splits complete and flagged, and adds warnings only when there are some', () => {
        expect(toSyncResult([model, { ...model, provider: null }])).toEqual({ complete: [model], flagged: [{ ...model, provider: null }] });
        expect(toSyncResult([model], ['x']).warnings).toEqual(['x']);
    });

    it('throws when every request failed, and warns when some did', async () => {
        const all = trackParts();
        await all.attempt(async () => { throw new Error('down'); });
        expect(() => all.finish(0)).toThrow('down');

        const some = trackParts();
        await some.attempt(async () => 1);
        await some.attempt(async () => { throw new Error('down'); });
        expect(some.finish(1)).toEqual(['1 of 2 requests failed, so some records are missing. down']);
    });

    it('leaves out entries that cannot be read, and fails when that is all of them', () => {
        const parts = trackParts();
        const map = (row: { name: string } | null) => (row!.name === 'skip' ? null : row!.name.toUpperCase());
        expect(parts.mapEach([{ name: 'a' }, null, { name: 'skip' }, { name: 'b' }], map)).toEqual(['A', 'B']);
        parts.note('Stopped early.');
        expect(parts.finish(2)).toEqual(['1 entry could not be read and was left out.', 'Stopped early.']);
        expect(() => parts.finish(0)).toThrow(/could be read/);
    });

    it('lets a cancel through', async () => {
        await expect(trackParts().attempt(async () => { throw new DOMException('x', 'AbortError'); })).rejects.toThrow('x');
    });

    it('treats a missing key as a quiet skip and a changed format as an error', () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        expect(skipWithoutKey('Cohere')).toEqual({ complete: [], flagged: [] });
        expect(log).toHaveBeenCalledOnce();
        log.mockRestore();
        expect(() => requireList({ error: 'x' }, 'Cohere')).toThrow(/format this app does not know/);
    });
});
