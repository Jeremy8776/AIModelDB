// @vitest-environment jsdom
/** Sources that keep a copy or the hashes of what they read, so that a sync asks only for news. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearEntityList } from '../../storage/entityStorage';
import { clearSyncCursors } from '../../sync/syncCursor';
import { openLlmLeaderboardSource } from './benchmarks/open-llm-leaderboard';
import { openModelDBFetcher } from './registries/openmodeldb';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, value); },
        removeItem: (key: string) => { data.delete(key); },
    });
    await Promise.all(['openLlmScores.1', 'openModelDbHashes'].map(clearEntityList));
});
afterEach(() => vi.unstubAllGlobals());

describe('OpenModelDB', () => {
    let files: Record<string, string>;
    let broken: string;
    let read: string[];
    beforeEach(() => {
        files = { a: 'sha-a', b: 'sha-b' };
        broken = '';
        read = [];
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (url.includes('/trees/')) return json({ tree: Object.entries(files).map(([name, sha]) => ({ path: `data/models/${name}.json`, sha })) });
            const name = url.split('/').pop()!.replace('.json', '');
            read.push(name);
            return name === broken ? json({}, 500) : json({ name });
        }));
    });
    const sync = async (fullRefresh = false) => {
        read = [];
        return openModelDBFetcher.fetch({ dataSources: { openmodeldb: true }, fullRefresh });
    };

    it('reads only new and changed files after the first sync, and all of them in a full one', async () => {
        await sync();
        expect(read).toEqual(['a', 'b']);
        expect((await sync()).complete).toEqual([]);
        files = { a: 'sha-a2', b: 'sha-b', c: 'sha-c' };
        expect((await sync()).complete.map(m => m.name)).toEqual(['a', 'c']);
        await sync(true);
        expect(read).toEqual(['a', 'b', 'c']);
        clearSyncCursors(); // after "Delete all" or a restore
        await sync();
        expect(read).toHaveLength(3);
    });

    it('reads a file again when a request failed', async () => {
        broken = 'b';
        await sync();
        broken = '';
        await sync();
        expect(read).toContain('b');
    });
});

describe('Open LLM Leaderboard', () => {
    const rows = (status = 200) => vi.fn(async () => json({ rows: [{ row: { fullname: 'acme/one', 'Average ⬆️': 40 } }], num_rows_total: 1 }, status));

    it('reads the closed list once and keeps a copy', async () => {
        const network = rows();
        vi.stubGlobal('fetch', network);
        const first = await openLlmLeaderboardSource.fetch({});
        expect(first.scores).toHaveLength(1);
        expect(await openLlmLeaderboardSource.fetch({})).toEqual(first);
        expect(network).toHaveBeenCalledTimes(1);
    });

    it('keeps no copy of a list it could not read', async () => {
        vi.stubGlobal('fetch', rows(500));
        await expect(openLlmLeaderboardSource.fetch({})).rejects.toThrow(/server problem/);
        vi.stubGlobal('fetch', rows());
        expect((await openLlmLeaderboardSource.fetch({})).scores).toHaveLength(1);
    });
});
