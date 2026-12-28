/** Payloads follow the public API reference. Civitai blocks this region, so they were not checked live. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCivitai, isInventedCivitaiModel, mapCivitaiModel, type CivitaiModel } from './civitai';
import { commercialUseOf } from '../../utils/license-utils';

const RAW: CivitaiModel = {
    id: 4201, name: 'Realistic Vision V6.0 B1', type: 'Checkpoint', nsfw: false,
    description: '<p>Photo model.</p><script>alert(1)</script><p>Use &amp; enjoy</p>',
    tags: ['photorealistic'], creator: { username: 'someone' },
    stats: { downloadCount: 1200, thumbsUpCount: 40 },
    allowNoCredit: false, allowCommercialUse: '{Image,RentCivit}', allowDerivatives: true, allowDifferentLicense: true,
    modelVersions: [
        { baseModel: 'SD 1.5', publishedAt: '2024-05-01T00:00:00Z', images: [{ url: 'https://image.civitai.com/a.jpeg', type: 'image' }, { url: 'https://image.civitai.com/b.mp4', type: 'video' }] },
        { baseModel: 'SD 1.5', publishedAt: '2023-01-01T00:00:00Z', images: [] },
    ],
};
const page = (items: unknown, nextCursor?: string) => new Response(JSON.stringify({ items, metadata: nextCursor ? { nextCursor } : {} }));

afterEach(() => vi.unstubAllGlobals());

describe('mapCivitaiModel', () => {
    it('maps the documented fields', () => {
        const model = mapCivitaiModel(RAW);
        expect(model).toMatchObject({
            id: 'civitai:4201', provider: 'someone', domain: 'ImageGen', url: 'https://civitai.com/models/4201',
            downloads: 1200, release_date: '2023-01-01', updated_at: '2024-05-01', images: ['https://image.civitai.com/a.jpeg'],
        });
        expect(model.description).toContain('Use & enjoy');
        expect(model.description).not.toContain('<');
        expect(model.license).toMatchObject({ commercial_use: true, attribution_required: true });
        expect(model.license.notes).toContain('Image, RentCivit');
    });

    it('reads commercial rights in both spellings, and claims nothing when they are missing', () => {
        const license = (allowCommercialUse: CivitaiModel['allowCommercialUse']) => mapCivitaiModel({ ...RAW, allowCommercialUse }).license;
        expect(license(['None'])).toMatchObject({ type: 'Non-Commercial', commercial_use: false });
        expect(license(['Rent'])).toMatchObject({ type: 'Custom', commercial_use: false });
        expect(license(['Sell']).commercial_use).toBe(true);
        expect(commercialUseOf(license(undefined))).toBeNull();
    });

    it('separates LoRA, upscaler and video models', () => {
        expect(mapCivitaiModel({ ...RAW, type: 'LORA' }).domain).toBe('LoRA');
        expect(mapCivitaiModel({ ...RAW, type: 'Upscaler' }).domain).toBe('Upscaler');
        expect(mapCivitaiModel({ ...RAW, modelVersions: [{ baseModel: 'Wan Video 2.2' }] }).domain).toBe('VideoGen');
    });
});

describe('fetchCivitai', () => {
    it('follows the cursor and leaves out taken-down models', async () => {
        const fetchSpy = vi.fn()
            .mockResolvedValueOnce(page([RAW, { ...RAW, id: 2, mode: 'TakenDown' }], 'c2'))
            .mockResolvedValueOnce(page([{ ...RAW, id: 3 }]));
        vi.stubGlobal('fetch', fetchSpy);
        const result = await fetchCivitai();
        expect(result.complete.map(m => m.id)).toEqual(['civitai:4201', 'civitai:3']);
        expect(String(fetchSpy.mock.calls[1][0])).toContain('cursor=c2');
    });

    it('reports a region block plainly and returns no made-up records', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"code":"REGION_BLOCKED"}', { status: 451 })));
        await expect(fetchCivitai()).rejects.toMatchObject({ status: 451, message: expect.stringMatching(/not available in your region/) });
    });

    it('keeps the first page with a warning when a later one fails', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page([RAW], 'c2')).mockResolvedValueOnce(new Response('', { status: 500 })));
        const result = await fetchCivitai();
        expect(result.complete).toHaveLength(1);
        expect(result.warnings).toHaveLength(1);
    });
});

describe('isInventedCivitaiModel', () => {
    it('matches the three old records and nothing else', () => {
        expect(isInventedCivitaiModel({ id: 'civitai-dreamshaper', name: 'DreamShaper v8' })).toBe(true);
        expect(isInventedCivitaiModel({ id: 'civitai-dreamshaper', name: 'DreamShaper XL' })).toBe(false);
        expect(isInventedCivitaiModel({ id: 'Lykon/dreamshaper-8', name: 'DreamShaper v8' })).toBe(false);
        expect(isInventedCivitaiModel({ id: 'constructor', name: 'x' })).toBe(false);
        expect(isInventedCivitaiModel(mapCivitaiModel(RAW))).toBe(false);
    });
});
