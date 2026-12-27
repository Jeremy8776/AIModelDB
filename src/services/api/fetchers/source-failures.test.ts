/** Sources with plain fetch code of their own: a total failure throws, a partial one warns. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPopularGenerativeRepos, mapPopularRepo } from './github';
import { mapOpenModel, openModelDBFetcher } from './registries/openmodeldb';
import { onnxModelZooFetcher } from './registries/onnx-model-zoo';
import { commercialUseOf } from '../utils/license-utils';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

describe('GitHub popular repos', () => {
    const repo = { name: 'cool-model', html_url: 'https://github.com/a/cool-model', owner: { login: 'a' }, license: { spdx_id: 'BSD-3-Clause' } };

    it('reads the licence from its SPDX id', () => {
        expect(mapPopularRepo(repo).license).toMatchObject({ name: 'BSD-3-Clause', type: 'OSI', commercial_use: true });
        expect(commercialUseOf(mapPopularRepo({ ...repo, license: { spdx_id: 'NOASSERTION', name: 'Other' } }).license)).toBeNull();
    });

    it('throws a rate limit message without the token', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 403)));
        await expect(fetchPopularGenerativeRepos(30)).rejects.toThrow(/limiting requests.*GitHub token/);
        await expect(fetchPopularGenerativeRepos(30, 'ghp_secretsecret')).rejects.toThrow(/^api\.github\.com rejected the API key \(403\)\.$/);
    });
});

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
