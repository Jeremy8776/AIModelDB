// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';
import { ollamaLibraryFetcher } from './ollama-library';
import { parseOllamaDetail, parseOllamaLibrary, parseOllamaLicenseFiles, withOllamaDetail } from './ollama-parse';
import { commercialUseOf } from '../../utils/license-utils';
import { commitSourceSync, planSourceSync } from '../../../sync/syncCursor';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-10-14T12:00:00Z');

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', `ollama-${name}.html`), 'utf8');

/** The live markup, cut down to one entry with a chosen name and date. */
const entry = (name: string, updated: string) => `<li><a href="/library/${name}"><h2><span>${name}</span></h2><p>A chat model</p>
  <span class="bg-[#ddf4ff]">7b</span><p><span><span>1.2M</span><span>&nbsp;Pulls</span></span>
  <span title="${updated}"><span>Updated&nbsp;</span><span>some time ago</span></span></p></a></li>`;
const listing = `<ul>${entry('fresh', 'Oct 12, 2026 9:00 AM UTC')}${entry('stale', 'Jul 1, 2026 9:00 AM UTC')}</ul>`;
const detail = fixture('llama3.1');

let requested: string[];

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, String(value)); },
        removeItem: (key: string) => { data.delete(key); },
    });
    requested = [];
    (window as unknown as { electronAPI: unknown }).electronAPI = {
        proxyRequest: vi.fn(async ({ url }: { url: string }) => {
            requested.push(url);
            return { success: true, data: url.endsWith('/library') ? listing : detail };
        }),
    };
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

/** The library records, then the model pages, as the sync reads them. */
const fetchAll = async (...args: Parameters<typeof ollamaLibraryFetcher.fetch>) => (await ollamaLibraryFetcher.fetch(...args)).details!();

const options = (fullRefresh = false) => ({ dataSources: { ollamaLibrary: true }, fullRefresh });

describe('Ollama Library incremental sync', () => {
    it('fetches every detail page the first time and records a cursor', async () => {
        const result = await fetchAll(options());
        expect(result.complete.map(m => m.name).sort()).toEqual(['fresh', 'stale']);
        expect(requested.filter(url => url.includes('/library/'))).toHaveLength(4); // the model page and its default variant, twice
        expect(planSourceSync('ollama-library').mode).toBe('incremental');
    });

    it('gives the library records before it opens any model page', async () => {
        const result = await ollamaLibraryFetcher.fetch(options());
        expect(requested).toEqual(['https://ollama.com/library']);
        expect(result.complete.map(m => m.name)).toEqual(['fresh', 'stale']);
        expect(planSourceSync('ollama-library').mode).toBe('full'); // the pages are still to be read
    });

    it('then only fetches models updated since the last sync (the listing is one cheap request)', async () => {
        commitSourceSync('ollama-library', planSourceSync('ollama-library'), NOW - 10 * DAY);
        const result = await fetchAll(options());
        expect(result.complete.map(m => m.name)).toEqual(['fresh']);
        expect(requested).toEqual(['https://ollama.com/library', 'https://ollama.com/library/fresh', 'https://ollama.com/library/llama3.1:latest']);
        expect(result.complete[0]).toMatchObject({ parameters: '7B', context_window: '128K' }); // details still enriched
    });

    it('fetches everything again on a full refresh', async () => {
        commitSourceSync('ollama-library', planSourceSync('ollama-library'), NOW - 10 * DAY);
        const result = await fetchAll(options(true));
        expect(result.complete).toHaveLength(2);
    });

    it('keeps the old cursor when a detail page fails, so the next sync retries', async () => {
        const proxy = (window as unknown as { electronAPI: { proxyRequest: ReturnType<typeof vi.fn> } }).electronAPI.proxyRequest;
        proxy.mockImplementation(async ({ url }: { url: string }) =>
            url.endsWith('/library') ? { success: true, data: listing } : { success: false, error: 'HTTP 500' });
        const result = await fetchAll(options());
        expect(planSourceSync('ollama-library').mode).toBe('full');
        expect(result.complete).toHaveLength(2);
        expect(result.warnings?.[0]).toMatch(/2 of 2 requests failed/);
    });

    it('does not move the cursor when the user cancels', async () => {
        const controller = new AbortController();
        const proxy = (window as unknown as { electronAPI: { proxyRequest: ReturnType<typeof vi.fn> } }).electronAPI.proxyRequest;
        proxy.mockImplementation(async ({ url }: { url: string }) => {
            if (url.endsWith('/library')) return { success: true, data: listing };
            controller.abort();
            return { success: true, data: detail };
        });
        await fetchAll(options(), { abortSignal: controller.signal }).catch(() => undefined);
        expect(planSourceSync('ollama-library').mode).toBe('full');
    });

    it('throws when the page cannot be read or has another layout', async () => {
        const proxy = (window as unknown as { electronAPI: { proxyRequest: ReturnType<typeof vi.fn> } }).electronAPI.proxyRequest;
        proxy.mockResolvedValue({ success: false, status: 503 });
        await expect(fetchAll(options())).rejects.toThrow(/server problem/);
        proxy.mockResolvedValue({ success: true, data: '<main>New design</main>' });
        await expect(fetchAll(options())).rejects.toThrow(/page has changed/);
    });
});

describe('Ollama pages as they are today', () => {
    const models = parseOllamaLibrary(fixture('library'), load);
    const byName = (name: string) => models.find(m => m.name === name)!;

    it('reads sizes, pulls, badges and the exact date from the library page', () => {
        expect(byName('llama3.1')).toMatchObject({
            id: 'ollama-llama3.1', url: 'https://ollama.com/library/llama3.1', domain: 'LLM', parameters: '8B, 70B, 405B',
            downloads: 122_200_000, updated_at: '2024-11-30T22:34:00.000Z', release_date: null,
        });
        expect(byName('llama3.1').tags).toContain('tools');
        expect(byName('gemma3')).toMatchObject({ domain: 'Multimodal', parameters: '270M, 1B, 4B, 12B, 27B' });
        expect(byName('nomic-embed-text')).toMatchObject({ domain: 'Embedding', parameters: null });
    });

    it('reads the licence files of a variant page', () => {
        const row = (name: string, text: string) => `<div><div><a href="/library/x:latest/blobs/1"> ${name} </a></div><div> ${text} </div><div>12kB</div></div>`;
        const page = row('model', 'arch llama') + row('license', 'LLAMA 3.1 COMMUNITY LICENSE AGREEMENT\nLlama 3.1 Version');
        const files = parseOllamaLicenseFiles(page, load);
        expect(files).toEqual(['LLAMA 3.1 COMMUNITY LICENSE AGREEMENT Llama 3.1 Version']);
        expect(withOllamaDetail(byName('llama3.1'), { context: null, inputs: [] }, files)).toMatchObject({ provider: 'Meta', license: { name: 'Llama 3.1 Community License' } });
    });

    it('makes no licence claim from the library page', () => {
        expect(models.every(m => commercialUseOf(m.license) === null)).toBe(true);
    });

    it('reads the context window and inputs, never the download size', () => {
        expect(parseOllamaDetail(fixture('gemma3'), load)).toMatchObject({ context: '128K', inputs: ['text', 'image'] });
        expect(parseOllamaDetail(detail, load)).toEqual({ context: '128K', inputs: ['text'], variant: '/library/llama3.1:latest' });
        expect(parseOllamaDetail('<main>New design</main>', load)).toEqual({ context: null, inputs: [], variant: null });
        expect(withOllamaDetail(byName('llama3.1'), { context: '128K', inputs: ['text'] }).parameters).toBe('8B, 70B, 405B');
    });
});
