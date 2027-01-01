/** Sources with plain fetch code of their own: a total failure throws, a partial one warns. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapOpenModel, openModelDBFetcher } from './registries/openmodeldb';
import { onnxModelZooFetcher } from './registries/onnx-model-zoo';
import { commercialUseOf } from '../utils/license-utils';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

describe('OpenModelDB', () => {
    const options = { dataSources: { openmodeldb: true } };
    const tree = { tree: ['data/models/a.json', 'data/models/b.json', 'README.md'].map(path => ({ path })) };

    it('maps authors and licences', () => {
        const model = mapOpenModel('a', { name: 'A', author: ['x', 'y'], license: 'CC-BY-NC-SA-4.0', scale: 4 });
        expect(model).toMatchObject({ provider: 'x, y', tags: ['4x'], license: { type: 'Non-Commercial', share_alike: true } });
        expect(commercialUseOf(mapOpenModel('a', {}).license)).toBeNull();
    });

    it('warns when some files fail and throws when the listing does', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) =>
            url.includes('/trees/') ? json(tree) : url.endsWith('a.json') ? json({ name: 'A' }) : json({}, 500)));
        const result = await openModelDBFetcher.fetch(options);
        expect(result.complete.map(m => m.name)).toEqual(['A']);
        expect(result.warnings?.[0]).toMatch(/1 of 2 requests failed/);

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 500)));
        await expect(openModelDBFetcher.fetch(options)).rejects.toThrow(/server problem/);
    });
});

describe('ONNX Model Zoo', () => {
    it('throws when the manifest cannot be read', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 404)));
        await expect(onnxModelZooFetcher.fetch({ dataSources: {} })).rejects.toThrow(/no longer has this address/);
    });
});
