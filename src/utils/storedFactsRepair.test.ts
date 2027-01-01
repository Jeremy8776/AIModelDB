import { describe, expect, it } from 'vitest';
import { COMMERCIAL_API_LICENSE } from '../services/api/fetchers/providers/_shared';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { enrichModel } from '../services/mcp/agentWrites';
import type { Model } from '../types';
import { toNormalizedModel } from './importNormalization';
import { repairStoredFacts as repair } from './storedFactsRepair';
import { restoreStoredModels } from './storedModelRepair';
import { KAGGLE_ORGANIZATION_TAG } from './sourceCleanup';

const hub = (id: string, over: Partial<Model> = {}) => model({ id, name: id, source: 'HuggingFace', repo: `https://huggingface.co/${id}`, tags: [], release_date: null, context_window: null, ...over });
const hosting = (weights_available: boolean) => ({ weights_available, api_available: true, on_premise_friendly: weights_available });

describe('repairStoredFacts', () => {
    it('replaces a size that the old code misread, and keeps any other', () => {
        expect(repair(hub('Qwen/Qwen3-0.6B', { parameters: '6B' })).parameters).toBe('0.6B');
        expect(repair(hub('acme/yue2-tunes', { parameters: '3B', tags: ['base_model:x/y-2.3b'] })).parameters).not.toBe('3B');
        const counted = hub('Qwen/Qwen3-0.6B', { parameters: '752M' });
        expect(repair(counted)).toBe(counted);
    });

    it('takes the domain from the task, for a joined record only when nobody knew it', () => {
        const tags = ['task:text-classification'];
        expect(repair(hub('acme/one', { domain: 'Other', tags })).domain).toBe('Classifier');
        expect(repair(hub('acme/one', { domain: 'LLM', tags })).domain).toBe('Classifier');
        expect(repair(hub('acme/one', { domain: 'LLM', tags, source: 'HuggingFace, OpenRouter' })).domain).toBe('LLM');
    });

    it('keeps a domain that an agent set, and still fills one that nobody knew', () => {
        const tags = ['task:text-generation'];
        const { models: [corrected] } = enrichModel([hub('acme/one', { domain: 'LLM', tags })],
            { id: 'acme/one', fields: { domain: 'VLM' }, evidence_url: 'https://example.com/card' });
        expect(corrected.domain).toBe('VLM');
        expect(repair(corrected)).toBe(corrected);
        expect(repair(hub('acme/one', { domain: 'Other', tags, source: 'HuggingFace, mcp-agent' })).domain).toBe('LLM');
        const mobilenet = model({ id: 'kaggle:google/mobilenet', name: 'mobilenet', source: 'Kaggle, mcp-agent', domain: 'VLM', tags: ['image classification'] });
        expect(repair(mobilenet).domain).toBe('VLM');
    });

    it('files a stored image classifier as one', () => {
        expect(repair(model({ id: 'kaggle:google/mobilenet', name: 'mobilenet', source: 'Kaggle', domain: 'VLM', tags: ['image classification'] })).domain).toBe('Classifier');
    });

    it('drops the closed-API licence from open models, and keeps it on closed ones', () => {
        const proprietary = { license: COMMERCIAL_API_LICENSE, context_window: null };
        expect(repair(model({ ...proprietary, source: 'OpenRouter', hosting: hosting(true) })).license.name).toBe('Unknown');
        expect(repair(model({ ...proprietary, source: 'Cohere', hosting: hosting(false) })).license.name).toBe('Unknown');
        expect(repair(model({ ...proprietary, source: 'OpenRouter', hosting: hosting(false) })).license.name).toBe('Proprietary');
    });

    it('clears the false release date and the context of an image model, and finds the maker behind Ollama', () => {
        expect(repair(hub('bert-base', { release_date: '2022-03-02' })).release_date).toBeNull();
        expect(repair(model({ source: 'OpenRouter', domain: 'ImageGen', context_window: '46864' })).context_window).toBeNull();
        expect(repair(model({ id: 'ollama-llama3.1', source: 'Ollama Library', provider: 'Ollama Library' })).provider).toBe('Meta');
    });

    it('never touches a field the user edited, and changes nothing the second time', () => {
        const edited = hub('Qwen/Qwen3-0.6B', { parameters: '6B', release_date: '2022-03-02', editedFields: ['parameters'] });
        const once = repair(edited);
        expect(once).toMatchObject({ parameters: '6B', release_date: null });
        expect(repair(once)).toBe(once);
    });
});

describe('rows that are not models', () => {
    const alias = model({ id: 'openrouter:~acme/one-latest', source: 'OpenRouter' });
    const upload = model({ id: 'kaggle:someone/copy', source: 'Kaggle' });
    const torrent = model({ id: 'civitasbay-1', source: 'CivitasBay' });

    it('go, unless the user marked or edited them', () => {
        expect(restoreStoredModels([alias, upload, torrent])).toEqual([]);
        for (const row of [alias, upload, torrent]) {
            expect(restoreStoredModels([{ ...row, isFavorite: true }])).toHaveLength(1);
            expect(restoreStoredModels([{ ...row, editedFields: ['name'] }])).toHaveLength(1);
        }
    });

    it('do not include the rows of an organisation, or one that another source has too', () => {
        const kept = [
            model({ id: 'kaggle:google/gemma', source: 'Kaggle' }),
            model({ id: 'kaggle:new-lab/one', source: 'Kaggle', tags: [KAGGLE_ORGANIZATION_TAG] }),
            model({ id: 'kaggle:someone/two', source: 'HuggingFace, Kaggle' }),
        ];
        expect(restoreStoredModels(kept).map(m => m.id)).toEqual(kept.map(m => m.id));
    });

    it('drops a repository of the old GitHub source, unless it is a favourite or also a model elsewhere', () => {
        const tool = model({ id: 'pytorch', name: 'pytorch', source: 'GitHub', url: 'https://github.com/pytorch/pytorch', repo: 'https://github.com/pytorch/pytorch' });
        expect(restoreStoredModels([tool])).toEqual([]);
        expect(restoreStoredModels([{ ...tool, isFavorite: true }])).toHaveLength(1);
        expect(restoreStoredModels([{ ...tool, source: 'GitHub, HuggingFace' }])).toHaveLength(1);
    });

    it('stay when the user imported them, also with the name of a removed source', () => {
        const rows = ['GitHub', 'CivitasBay'].flatMap(source => [{ name: 'My model', source }, { id: 'own-1', name: 'Other', source }]);
        const imported = rows.map((row, i) => toNormalizedModel(row, i));
        expect(restoreStoredModels(imported)).toEqual(imported);
        const ownExport = model({ id: 'mine', name: 'Mine', source: 'GitHub', url: 'https://github.com/me/mine-weights', repo: null });
        expect(restoreStoredModels([ownExport])).toEqual([ownExport]);
    });

    it('a record CivitasBay shared with another source loses only its part', () => {
        const shared = model({ source: 'Civitai, CivitasBay', url: 'https://civitasbay.org/torrent/1', links: [{ label: 'CivitasBay', url: 'https://civitasbay.org/torrent/1' }, { label: 'Civitai', url: 'https://civitai.com/models/1' }] });
        expect(repair(shared)).toMatchObject({ source: 'Civitai', url: null, links: [{ label: 'Civitai', url: 'https://civitai.com/models/1' }] });
    });
});
