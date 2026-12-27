import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({ callProviderLLM: vi.fn() }));

import { parseDiscoveryReply, runLLMDiscovery, UNVERIFIED_TAG } from './DiscoveryService';
import type { SyncOptions } from './SyncTypes';

const good = { id: 'acme-1', name: 'Acme One', url: 'https://acme.test/one', domain: 'LLM' };

describe('parseDiscoveryReply', () => {
    it('unwraps {"models": [...]} and accepts a bare array', () => {
        expect(parseDiscoveryReply([{ models: [good] }])).toHaveLength(1);
        expect(parseDiscoveryReply({ models: [good] })).toHaveLength(1);
        expect(parseDiscoveryReply([good])).toHaveLength(1);
    });

    it('drops blanks, refusals and records without an id, a name or a web page', () => {
        expect(parseDiscoveryReply([{}])).toEqual([]);
        expect(parseDiscoveryReply([{ models: [] }])).toEqual([]);
        expect(parseDiscoveryReply(['I cannot help with that'])).toEqual([]);
        expect(parseDiscoveryReply([
            { ...good, id: ' ' },
            { ...good, name: '' },
            { ...good, url: undefined },
            { ...good, url: 'javascript:alert(1)' },
            { ...good, url: 'not a url' },
            { ...good, domain: 'Spaceship' },
        ])).toEqual([]);
    });

    it('tags as unverified and drops claims nothing backs', () => {
        const [model] = parseDiscoveryReply([{
            ...good, downloads: 5_000_000, images: ['https://x.test/a.png'], isFavorite: true,
            tags: ['chat'], license: { name: 'Acme' },
        }]);
        expect(model.tags).toEqual(['chat', UNVERIFIED_TAG]);
        expect(model.source).toBe('AI Discovery');
        expect(model.license.commercial_use).toBe(false);
        expect(model).not.toHaveProperty('downloads');
        expect(model).not.toHaveProperty('images');
        expect(model).not.toHaveProperty('isFavorite');
    });
});

describe('local Ollama', () => {
    afterEach(() => { vi.unstubAllGlobals(); });
    const options = {
        dataSources: { localDiscovery: true },
        apiConfig: { ollama: { enabled: true, baseUrl: 'http://127.0.0.1:11434/' } },
    } as unknown as SyncOptions;

    it('runs on its own toggle, without the paid opt-in', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ models: [{ name: 'llama3:8b' }] }) })));
        const { models, errors } = await runLLMDiscovery(options);
        expect(models.map(m => m.id)).toEqual(['local-ollama-llama3-8b']);
        expect(errors).toEqual([]);
    });

    it('reports Ollama by name when it does not answer', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));
        const { errors } = await runLLMDiscovery(options);
        expect(errors).toEqual([{ source: 'Local Ollama', message: 'Ollama did not answer at http://127.0.0.1:11434. Is it running?' }]);
    });
});
