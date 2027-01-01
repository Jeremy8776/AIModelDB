import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntitySource } from '../sources/entitySources';
import { runEntitySources, type EntitySyncProgress, type SourceJob } from './runEntitySources';

const KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];
const catalog: EntitySource[] = [...KEYS.map(key => ({ key, label: key.toUpperCase(), description: '', status: 'available' as const })), { key: 'soon', label: 'Soon', description: '', status: 'planned' }];
const tick = (times = 1) => new Promise(resolve => setTimeout(resolve, times * 5));

function start(jobs: SourceJob<string>[], switches: Record<string, boolean> = {}, controller = new AbortController()) {
    const got: string[] = [];
    const events: string[] = [];
    const progress: EntitySyncProgress[] = [];
    const errors = runEntitySources<string>({
        jobs, catalog, switches, signal: controller.signal,
        onRecords: records => { got.push(...records); events.push(...records); },
        onSourceDone: () => events.push('done'), onProgress: p => progress.push(p),
    });
    return { got, events, progress, errors, controller };
}
/** Gives `records` after `wait` ticks. */
const gives = (key: string, wait: number, records: string[], over: Partial<SourceJob<string>> = {}): SourceJob<string> =>
    ({ key, run: async ({ add }) => { await tick(wait); add(records); }, ...over });

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('runEntitySources', () => {
    it('passes records on in the order of the list, whichever source answers first', async () => {
        const run = start([gives('a', 6, ['a1']), gives('b', 1, ['b1']), gives('c', 3, ['c1'])]);
        await run.errors;
        expect(run.events).toEqual(['a1', 'done', 'b1', 'done', 'c1', 'done']);
    });

    it('shows the pages of the first source at once', async () => {
        let finish = () => {};
        const run = start([{ key: 'a', run: async ({ add }) => { add(['page 1']); await new Promise<void>(resolve => { finish = resolve; }); } }, gives('b', 0, ['b1'])]);
        await tick(3);
        expect(run.got).toEqual(['page 1']);
        finish();
        await run.errors;
        expect(run.got).toEqual(['page 1', 'b1']);
    });

    it('runs four at a time, and GitHub sources one at a time', async () => {
        let all = 0, gitHub = 0, mostAll = 0, mostGitHub = 0;
        const busy = (key: string, usesGitHub: boolean): SourceJob<string> => ({ key, usesGitHub, run: async () => {
            mostAll = Math.max(mostAll, ++all);
            if (usesGitHub) mostGitHub = Math.max(mostGitHub, ++gitHub);
            await tick(2);
            all--;
            if (usesGitHub) gitHub--;
        } });
        const run = start(KEYS.map(key => busy(key, false)));
        await run.errors;
        expect(mostAll).toBe(4);
        const mixed = start(KEYS.map((key, i) => busy(key, i < 4)));
        await mixed.errors;
        expect(mostGitHub).toBe(1);
        expect(mixed.progress[mixed.progress.length - 1]).toMatchObject({ current: 6, total: 6, source: '' });
    });

    it('keeps what a failing source gave, goes on, and reports problems in list order', async () => {
        const run = start([
            { key: 'a', run: async ({ add, warn }) => { add(['a1']); await tick(4); warn('1 page missing'); throw new Error('down'); } },
            { key: 'b', run: async () => { throw new Error('refused'); } }, gives('c', 0, ['c1']),
        ]);
        expect(await run.errors).toEqual(['a: 1 page missing', 'a: down', 'b: refused']);
        expect(run.got).toEqual(['a1', 'c1']);
    });

    it('skips a source that is off or not in the app yet', async () => {
        const run = start([gives('a', 0, ['a1']), gives('b', 0, ['b1']), gives('soon', 0, ['x'])], { a: false });
        await run.errors;
        expect(run.got).toEqual(['b1']);
    });

    it('starts nothing more after a cancel, keeps what came in, and reports no error for it', async () => {
        const controller = new AbortController();
        const late = vi.fn();
        const stops: SourceJob<string> = { key: 'a', run: async () => { await tick(3); throw new DOMException('cancelled', 'AbortError'); } };
        const run = start([stops, gives('b', 0, ['b1']), gives('c', 9, []), gives('d', 9, []), gives('e', 9, []), { key: 'f', run: late }], {}, controller);
        await tick(1);
        controller.abort();
        expect(await run.errors).toEqual([]);
        expect(run.got).toEqual(['b1']);
        expect(late).not.toHaveBeenCalled();
    });

    it('runs `after` once the records of that source were passed on', async () => {
        const events: string[] = [];
        await runEntitySources<string>({
            jobs: [gives('a', 4, ['a1']), gives('b', 0, ['b1'], { after: () => events.push('after b') })], catalog, switches: {},
            signal: new AbortController().signal, onRecords: r => events.push(...r), onSourceDone: () => events.push('done'), onProgress: () => {},
        });
        expect(events).toEqual(['a1', 'done', 'b1', 'done', 'after b']);
    });
});
