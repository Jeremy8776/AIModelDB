import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '../../types';
import type { Fetcher, SyncCallbacks, SyncOptions, SyncResult } from './SyncTypes';

const sources = vi.hoisted(() => ({ list: [] as unknown[] }));
const callProviderLLM = vi.hoisted(() => vi.fn());
const callProviderText = vi.hoisted(() => vi.fn());
const translateChineseModels = vi.hoisted(() => vi.fn(async (models: unknown) => models));

vi.mock('./modelSources', () => ({ createModelSources: () => sources.list }));
vi.mock('../api', () => ({
    callProviderLLM,
    translateChineseModels,
}));
vi.mock('../api/providers/provider-calls', () => ({ callProviderText }));

import { orchestrateSync } from './SyncOrchestrator';

const model = (id: string, name: string, over: Partial<Model> = {}): Model => ({
    id, name, provider: 'Acme', domain: 'ImageGen', source: 'test', tags: [],
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
    ...over,
});

const source = (name: string, fetch: Fetcher['fetch']): Fetcher => ({ id: name, name, isEnabled: () => true, fetch });
const gives = (...models: Model[]) => async () => ({ complete: models, flagged: [] });

/** Runs a sync and records what would have been written to the database. */
async function run(options: Partial<SyncOptions> = {}, callbacks: SyncCallbacks = {}) {
    const stored: Model[] = [];
    const result = await orchestrateSync(
        { dataSources: {}, enableNSFWFiltering: true, ...options },
        { onModelsUpdate: models => stored.push(...models), ...callbacks }
    );
    return { result, storedIds: stored.map(m => m.id), stored };
}
const ids = (models: Model[]) => models.map(m => m.id);

const openai = { enabled: true, apiKey: 'test-key' };

beforeEach(() => {
    sources.list = [];
    callProviderLLM.mockReset();
    callProviderText.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Google Translate', () => {
    it('gets no text unless the user switched it on', async () => {
        sources.list = [source('A', gives(model('zh', '中文模型')))];
        translateChineseModels.mockClear();
        expect((await run()).result.complete.map(m => m.name)).toEqual(['中文模型']);
        expect(translateChineseModels).not.toHaveBeenCalled();
        await run({ translateWithGoogle: true });
        expect(translateChineseModels).toHaveBeenCalledTimes(1);
    });
});

describe('the gate in front of the database', () => {
    it('never stores an ignored or a blocked model', async () => {
        sources.list = [source('A', gives(
            model('clean', 'Landscape Painter'),
            model('gone', 'Old Model'),
            model('gone-by-url', 'Older Model', { url: 'https://x.test/old' }),
            model('bad', 'Nude Portrait Generator'),
            model('custom', 'Zorkblat Maker'),
        ))];
        const { result, storedIds } = await run({
            ignoredModels: ['gone', 'https://x.test/old'],
            customNSFWKeywords: ['zorkblat'],
        });
        expect(storedIds).toEqual(['clean']);
        expect(ids(result.complete)).toEqual(['clean']);
        expect(ids(result.flagged).sort()).toEqual(['bad', 'custom']);
    });

    it('does not put a denied model up for review again', async () => {
        sources.list = [source('A', async () => ({ complete: [], flagged: [model('denied', 'Half a record')] }))];
        const { result } = await run({ ignoredModels: ['denied'] });
        expect(result.flagged).toEqual([]);
    });

    it('blocks nothing when filtering is off, only tags', async () => {
        sources.list = [source('A', gives(model('bad', 'Nude Portrait Generator')))];
        const { result, stored } = await run({ enableNSFWFiltering: false });
        expect(result.flagged).toEqual([]);
        expect(stored[0]).toMatchObject({ id: 'bad', isNSFWFlagged: true, tags: ['nsfw'] });
    });

    it('respects a decision the user already made', async () => {
        sources.list = [source('A', gives(model('ok', 'Nude Lipstick Shades', { tags: ['nsfw', 'makeup'] })))];
        const { result, stored } = await run({
            knownModels: [model('ok', 'Nude Lipstick Shades', { nsfwOverride: 'safe', isNSFWFlagged: false })],
        });
        expect(result.flagged).toEqual([]);
        expect(stored[0]).toMatchObject({ isNSFWFlagged: false, tags: ['makeup'] });
    });
});

describe('details that take longer', () => {
    const later = (details: () => Promise<SyncResult>): Fetcher['fetch'] => async () => ({ complete: [model('a', 'Painter'), model('gone', 'Old')], flagged: [], details });

    it('shows the records at once and adds the details after the scores', async () => {
        let finish = () => {};
        const waiting = new Promise<void>(resolve => { finish = resolve; });
        sources.list = [source('Slow', later(async () => {
            await waiting;
            return { complete: [model('a', 'Painter', { context_window: '128K' }), model('gone', 'Old')], flagged: [], warnings: ['1 page missing'] };
        }))];
        const stored: Model[][] = [];
        const running = run({ ignoredModels: ['gone'] }, { onModelsUpdate: models => stored.push(models) });
        await vi.waitFor(() => expect(stored).toHaveLength(1));
        expect(stored[0]).toMatchObject([{ id: 'a' }]);
        finish();
        const { result } = await running;
        expect(stored[1]).toMatchObject([{ id: 'a', context_window: '128K' }]);
        expect(result.complete).toMatchObject([{ id: 'a', context_window: '128K' }]);
        expect(result).toMatchObject({ duplicates: 0, sourceErrors: [{ source: 'Slow', message: '1 page missing' }] });
    });

    it('keeps the records when the details fail', async () => {
        sources.list = [source('Slow', later(async () => { throw new Error('down'); }))];
        const { result } = await run({ ignoredModels: ['gone'] });
        expect(ids(result.complete)).toEqual(['a']);
        expect(result.sourceErrors).toEqual([{ source: 'Slow', message: 'down' }]);
    });
});

describe('source errors', () => {
    it('reports failures and warnings by source, and keeps the other sources', async () => {
        sources.list = [
            source('Broken', async () => { throw new Error('Request failed: 401'); }),
            source('Partial', async () => ({ complete: [model('p', 'Partial One')], flagged: [], warnings: ['2 pages failed'] })),
            source('Fine', gives(model('f', 'Fine One'))),
        ];
        const { result, storedIds } = await run();
        expect(storedIds.sort()).toEqual(['f', 'p']);
        expect(result.sourceErrors).toHaveLength(2);
        expect(result.sourceErrors).toEqual(expect.arrayContaining([
            { source: 'Broken', message: 'Request failed: 401' },
            { source: 'Partial', message: '2 pages failed' },
        ]));
        expect(result.cancelled).toBe(false);
    });
});

describe('cancelling', () => {
    it('returns at once with the finished sources, and drops what arrives later', async () => {
        const controller = new AbortController();
        let release: (value: { complete: Model[]; flagged: Model[] }) => void = () => {};
        const onLog = vi.fn();
        let slowCallbacks: SyncCallbacks | undefined;
        sources.list = [
            source('Fast', gives(model('fast', 'Fast One'), model('bad', 'Hentai Maker'))),
            source('Slow', (_, callbacks) => {
                slowCallbacks = callbacks;
                return new Promise(resolve => { release = resolve; });
            }),
        ];
        const pending = run({}, { abortSignal: controller.signal, onLog });
        await new Promise(resolve => setTimeout(resolve, 0));
        controller.abort();
        const { result, stored } = await pending;

        expect(result).toMatchObject({ cancelled: true, sourceErrors: [] });
        expect(ids(result.complete)).toEqual(['fast']);
        expect(ids(result.flagged)).toEqual(['bad']);

        const messages = onLog.mock.calls.length;
        release({ complete: [model('late', 'Late One')], flagged: [] });
        slowCallbacks?.onLog?.('still going');
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(ids(stored)).toEqual(['fast']);
        expect(onLog).toHaveBeenCalledTimes(messages);
    });
});

describe('paid AI safety check', () => {
    const apiConfig = { openai } as unknown as SyncOptions['apiConfig'];
    beforeEach(() => {
        sources.list = [source('A', gives(model('old', 'Stored One'), model('new-1', 'Fresh One'), model('new-2', 'Fresh Two')))];
        callProviderText.mockResolvedValue(JSON.stringify({ 'new-1': { isNSFW: true, reason: 'x' } }));
    });
    const knownModels = [model('old', 'Stored One')];

    it('sends nothing unless the user opted in', async () => {
        const onConfirmLLMCheck = vi.fn(async () => true);
        const { result } = await run({ apiConfig, knownModels }, { onConfirmLLMCheck });
        expect(onConfirmLLMCheck).not.toHaveBeenCalled();
        expect(callProviderText).not.toHaveBeenCalled();
        expect(result.complete).toHaveLength(3);
    });

    it('asks first, with the number of new models, and sends nothing on a no', async () => {
        const onConfirmLLMCheck = vi.fn(async () => false);
        await run({ apiConfig, knownModels, aiSafetyCheck: true }, { onConfirmLLMCheck });
        expect(onConfirmLLMCheck).toHaveBeenCalledWith(2, expect.any(Number));
        expect(callProviderText).not.toHaveBeenCalled();
    });

    it('sends nothing when there is no way to ask', async () => {
        await run({ apiConfig, knownModels, aiSafetyCheck: true });
        expect(callProviderText).not.toHaveBeenCalled();
    });

    it('checks only new models, and takes a flagged one back', async () => {
        const onModelsBlocked = vi.fn();
        const { result } = await run(
            { apiConfig, knownModels, aiSafetyCheck: true },
            { onConfirmLLMCheck: async () => true, onModelsBlocked }
        );
        expect(callProviderText).toHaveBeenCalledTimes(1);
        const sent = JSON.parse(callProviderText.mock.calls[0][3]) as { id: string }[];
        expect(sent.map(m => m.id)).toEqual(['new-1', 'new-2']);
        expect(ids(result.complete)).toEqual(['old', 'new-2']);
        expect(ids(result.flagged)).toEqual(['new-1']);
        expect(ids(onModelsBlocked.mock.calls[0][0])).toEqual(['new-1']);
    });

    it('says so when requests fail', async () => {
        callProviderText.mockRejectedValue(new Error('429'));
        const { result } = await run(
            { apiConfig, knownModels, aiSafetyCheck: true },
            { onConfirmLLMCheck: async () => true }
        );
        expect(result.complete).toHaveLength(3);
        expect(result.sourceErrors?.[0]).toMatchObject({ source: 'AI safety check', message: expect.stringContaining('1 of 1') });
    });
});

describe('AI discovery', () => {
    const apiConfig = { openai } as unknown as SyncOptions['apiConfig'];
    const suggestion = { id: 'novel-1', name: 'Novel One', url: 'https://example.com/novel' };

    it('is off unless the user opted in, whatever the old source toggle says', async () => {
        await run({ apiConfig, dataSources: { apiDiscovery: true } as Record<string, boolean> });
        expect(callProviderLLM).not.toHaveBeenCalled();
    });

    it('adds new suggestions but never changes a model a real source has', async () => {
        sources.list = [source('A', gives(model('real', 'Known Model Alpha', { domain: 'LLM', parameters: '7B' })))];
        callProviderLLM.mockResolvedValue([{
            models: [suggestion, { id: 'x', name: 'Known Model Alpha', domain: 'LLM', parameters: '999B', url: 'https://example.com/k' }],
        }]);
        const { result } = await run({ apiConfig, aiDiscoveryEnabled: true });
        expect(ids(result.complete)).toEqual(['real', 'novel-1']);
        expect(result.complete[0]).toMatchObject({ parameters: '7B', source: 'test' });
        expect(result.complete[1].tags).toContain('unverified');
    });

    it('reports a failed call', async () => {
        callProviderLLM.mockRejectedValue(new Error('no quota'));
        const { result } = await run({ apiConfig, aiDiscoveryEnabled: true });
        expect(result.sourceErrors).toEqual([{ source: 'AI Discovery', message: 'no quota' }]);
    });
});
