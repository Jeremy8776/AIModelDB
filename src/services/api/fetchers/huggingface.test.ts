import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHuggingFaceModels, huggingFaceListUrl, mapHuggingFaceModel } from './huggingface';

const NEXT = 'https://huggingface.co/api/models?cursor=';
const rows = (page: number, count = 2) => Array.from({ length: count }, (_, i) => ({ id: `org/m${page}-${i}`, tags: [] }));

/** Answers the main list with `answer`. The separate decision model list gives `decisions`. */
function electron(answer: (call: number, url: string) => object, decisions: object[] = []) {
    const main = vi.fn((url: string) => answer(main.mock.calls.length, url));
    const proxyRequest = async ({ url }: { url: string }) =>
        (url.includes('filter=decision-model') ? { success: true, data: decisions } : main(url));
    window.electronAPI = { isElectron: true, proxyRequest, proxyCancel: vi.fn() } as unknown as Window['electronAPI'];
    return main;
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (window as { electronAPI?: unknown }).electronAPI;
});

describe('mapHuggingFaceModel', () => {
    it('keeps the modified date and reads the licence tag', () => {
        const model = mapHuggingFaceModel({
            id: 'sentence-transformers/all-MiniLM-L6-v2', lastModified: '2026-06-01T06:29:13.000Z', createdAt: '2022-03-02T23:29:05.000Z',
            downloads: 5, likes: 2, pipeline_tag: 'sentence-similarity', tags: ['pytorch', 'license:cc-by-nc-4.0'],
        });
        expect(model).toMatchObject({ provider: 'sentence-transformers', updated_at: '2026-06-01', release_date: '2022-03-02' });
        expect(model.license).toMatchObject({ name: 'CC-BY-NC-4.0', type: 'Non-Commercial', commercial_use: false });
        expect(model.tags).toContain('task:sentence-similarity');
    });
});

describe('fetchHuggingFaceModels', () => {
    it('asks for lastModified with expand and at most 1000 a page', () => {
        const params = new URL(huggingFaceListUrl()).searchParams;
        expect(params.getAll('expand[]')).toContain('lastModified');
        expect(params.get('limit')).toBe('1000');
    });

    it('follows nextUrl in Electron until there is none', async () => {
        const proxy = electron(call => ({ success: true, data: rows(call), nextUrl: call < 3 ? NEXT + call : undefined }));
        const result = await fetchHuggingFaceModels();
        expect(proxy).toHaveBeenCalledTimes(3);
        expect(result.complete).toHaveLength(6);
        expect(result.warnings).toBeUndefined();
    });

    it('follows the Link header in a browser', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify(rows(1)), { headers: { link: `<${NEXT}2>; rel="next"` } }))
            .mockResolvedValueOnce(new Response(JSON.stringify(rows(2))))
            .mockResolvedValueOnce(new Response('[]')));
        expect((await fetchHuggingFaceModels()).complete).toHaveLength(4);
    });

    it('adds the decision models that are not in the main list', async () => {
        const tagged = { tags: ['image-text-to-text', 'decision-model'] };
        electron(call => ({ success: true, data: rows(call) }), [{ id: 'org/m1-0', ...tagged }, { id: 'org/decider', ...tagged }]);
        const { complete } = await fetchHuggingFaceModels();
        expect(complete.map(m => m.id)).toEqual(['org/m1-0', 'org/m1-1', 'org/decider']);
        expect(complete[2].domain).toBe('Decision');
    });

    it('stops at the cap and never asks for the same page twice', async () => {
        const capped = electron(call => ({ success: true, data: rows(call), nextUrl: NEXT + call }));
        expect((await fetchHuggingFaceModels(3)).complete).toHaveLength(3);
        expect(capped).toHaveBeenCalledTimes(2);

        const loop = electron(() => ({ success: true, data: rows(1), nextUrl: `${NEXT}same` }));
        await fetchHuggingFaceModels();
        expect(loop).toHaveBeenCalledTimes(2);
    });

    it('waits for a short rate limit, then goes on', async () => {
        vi.useFakeTimers();
        const proxy = electron(call => (call === 1 ? { success: false, status: 429, retryAfter: 5 } : { success: true, data: rows(call) }));
        const pending = fetchHuggingFaceModels();
        await vi.advanceTimersByTimeAsync(4000);
        expect(proxy).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1000);
        expect((await pending).complete).toHaveLength(2);
    });

    it('keeps earlier pages with a warning, and throws when the first page fails', async () => {
        electron(call => (call === 1 ? { success: true, data: rows(1), nextUrl: `${NEXT}2` } : { success: false, status: 429, retryAfter: 290 }));
        const partial = await fetchHuggingFaceModels();
        expect(partial.complete).toHaveLength(2);
        expect(partial.warnings?.[0]).toMatch(/limiting requests/);

        electron(() => ({ success: false, status: 500 }));
        await expect(fetchHuggingFaceModels()).rejects.toThrow(/server problem/);
        electron(() => ({ success: true, data: [] }));
        await expect(fetchHuggingFaceModels()).rejects.toThrow(/no models/);
    });

    it('stops between pages when the user cancels', async () => {
        const controller = new AbortController();
        const proxy = electron(call => { controller.abort(); return { success: true, data: rows(call), nextUrl: NEXT + call }; });
        await expect(fetchHuggingFaceModels(10_000, { abortSignal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
        expect(proxy).toHaveBeenCalledTimes(1);
    });
});
