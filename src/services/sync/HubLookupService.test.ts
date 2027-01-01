import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '../../types';
import { COMMERCIAL_API_LICENSE } from '../api/fetchers/providers/_shared';
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../api/utils/license-utils';
import { modelsToLookUp, runHubLookup } from './HubLookupService';

const open = (id: string, extra: Partial<Model> = {}): Model => ({
    id: `openrouter:${id}`, name: id, domain: 'LLM', source: 'OpenRouter', repo: `https://huggingface.co/${id}`, license: UNKNOWN_LICENSE,
    hosting: { weights_available: true, api_available: true, on_premise_friendly: false }, ...extra,
});
const options = { dataSources: { huggingface: true } };

afterEach(() => vi.unstubAllGlobals());

describe('modelsToLookUp', () => {
    it('asks only about hub models without a licence name, here and in the database', () => {
        const wanted = open('org/new');
        const list = [
            wanted,
            open('org/known'),
            open('org/licensed', { license: licenseInfoFrom('MIT') }),
            open('org/closed', { repo: null }),
            open('org/pulled', { source: 'HuggingFace, OpenRouter' }),
            open('org/edited', { editedFields: ['license'] }),
            open('org/../secret', { repo: 'https://huggingface.co/org/../../secret' }),
        ];
        expect(modelsToLookUp(list, [open('org/known', { license: licenseInfoFrom('Apache-2.0') })])).toEqual([wanted]);
        expect(modelsToLookUp([wanted], [open('org/new', { license: COMMERCIAL_API_LICENSE })])).toEqual([wanted]);
    });
});

describe('runHubLookup', () => {
    it('fills the licence and the size, and leaves a model alone when the request fails', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('org/gone')
            ? new Response('{}', { status: 401 })
            : new Response(JSON.stringify({ id: 'org/nc', tags: ['license:cc-by-nc-4.0'], safetensors: { total: 111e9 } })))));
        const changed = await runHubLookup([open('org/nc'), open('org/gone')], options);
        expect(changed).toHaveLength(1);
        expect(changed[0]).toMatchObject({ id: 'openrouter:org/nc', parameters: '111B', license: { name: 'CC-BY-NC-4.0', commercial_use: false } });
    });

    it('gets to every model over several syncs, also when the first ones never give a licence', async () => {
        const data = new Map<string, string>();
        vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } });
        const asked: string[] = [];
        vi.stubGlobal('fetch', vi.fn(async (url: string) => { asked.push(String(url).match(/models\/(org\/\w+)/)![1]); return new Response('{}', { status: 401 }); }));
        const list = Array.from({ length: 200 }, (_, i) => open(`org/m${i}`));
        await runHubLookup(list, options);
        expect(asked).toHaveLength(120);
        await runHubLookup(list, options);
        expect(new Set(asked).size).toBe(200);
    });

    it('does nothing when Hugging Face is turned off', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        expect(await runHubLookup([open('org/nc')], { dataSources: {} })).toEqual([]);
        expect(fetch).not.toHaveBeenCalled();
    });
});
