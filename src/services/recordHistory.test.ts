import { beforeEach, describe, expect, it, vi } from 'vitest';
import { model, server } from './mcp/agentFixtures.test-utils';
import { beginHistory, clearRecordHistory, endHistory, favouriteChanges, isNewSince, lastConfirmed, noteCancelled, noteConfirmed, recordHistory, type Lists } from './recordHistory';
import { isRepackagedCopy } from '../utils/modelCopies';

vi.mock('./storage/entityStorage', () => ({ loadEntityList: vi.fn(async () => null), saveEntityList: vi.fn(async () => { }) }));

const lists = (models: string[], servers: string[] = []): Lists => ({ models: models.map(id => model({ id })), mcp: servers.map(id => server({ id })), skills: [] });
const first = new Date('2027-01-01T10:00:00Z');
const second = new Date('2027-01-10T10:00:00Z');
const isNew = (id: string, since: 'sync' | '7d' | '30d', now = second) => isNewSince(recordHistory(), 'models', { id }, since, now);

beforeEach(() => clearRecordHistory());

describe('what is new', () => {
    it('counts only what a sync brings in, not the first sync and not what was there', async () => {
        beginHistory(lists([], ['old']));
        await endHistory(lists(['a', 'b'], ['old', 'fresh']), first);
        expect(isNew('a', '30d', first)).toBe(false); // the first sync of the list is the baseline
        expect(isNewSince(recordHistory(), 'mcp', { id: 'fresh' }, 'sync', first)).toBe(true);
        expect(isNewSince(recordHistory(), 'mcp', { id: 'old' }, 'sync', first)).toBe(false);
    });

    it('an import between two syncs is not new', async () => {
        beginHistory(lists(['a']));
        await endHistory(lists(['a', 'b']), first);
        beginHistory(lists(['a', 'b', 'imported']));
        await endHistory(lists(['a', 'b', 'imported', 'c']), second);
        expect(['b', 'imported', 'c'].map(id => isNew(id, 'sync'))).toEqual([false, false, true]);
        expect(isNew('b', '7d')).toBe(false);
        expect(isNew('b', '30d')).toBe(true);
    });

    it('the last sync stays the last one that did something, when the next is cancelled or gets no answer', async () => {
        beginHistory(lists(['a']));
        await endHistory(lists(['a', 'b']), first);
        beginHistory(lists(['a', 'b']));
        await endHistory(lists(['a', 'b']), second); // refused, or no source answered
        expect(isNew('b', 'sync')).toBe(true);
        beginHistory(lists(['a', 'b']));
        noteConfirmed('models', [{ id: 'a' }]);
        noteCancelled();
        await endHistory(lists(['a', 'b']), second);
        expect(isNew('b', 'sync')).toBe(true);
        beginHistory(lists(['a', 'b']));
        noteConfirmed('models', [{ id: 'a' }]);
        await endHistory(lists(['a', 'b']), second); // a full sync without news
        expect(isNew('b', 'sync')).toBe(false);
    });

    it('a merge does not make a known record new', async () => {
        beginHistory(lists(['a']));
        await endHistory(lists(['a']), first);
        beginHistory(lists(['a']));
        await endHistory({ ...lists([]), models: [{ id: 'z', mergedIds: ['a'] } as never] }, second);
        expect(isNew('z', 'sync')).toBe(false);
    });

    it('remembers when a source last sent a record', async () => {
        beginHistory(lists(['a', 'b']));
        noteConfirmed('models', [{ id: 'a' }]);
        await endHistory(lists(['a', 'b']), first);
        beginHistory(lists(['a', 'b']));
        await endHistory(lists(['a', 'b']), second);
        expect(lastConfirmed(recordHistory(), 'models', { id: 'a' })).toBe(first.toISOString());
        expect(lastConfirmed(recordHistory(), 'models', { id: 'b' })).toBeNull();
    });
});

describe('favourite changes', () => {
    const priced = (input: number, date: string | null) => model({
        id: 'a', isFavorite: true, pricing: [{ unit: '1M tokens', input, output: 10, currency: 'USD' }], retirements: [{ host: 'OpenRouter', date }],
    });

    it('reports a new price and a new retirement date, and nothing when they stay', () => {
        const [change] = favouriteChanges([priced(2, null)], [priced(3, '2027-03-30')], 'now');
        expect(change.price).toMatchObject({ from: { input: 2 }, to: { input: 3 } });
        expect(change.retirement?.to?.date).toBe('2027-03-30');
        expect(favouriteChanges([priced(2, null)], [priced(2, null)], 'now')).toEqual([]);
    });
});

describe('repackaged copies', () => {
    it.each(['mobius-1-flash-GGUF', 'org/Qwen3-8B-AWQ', 'llama-3-4bit', 'Model-Q4_K_M', 'x-exl2-5.0bpw', 'Foo.i1-GGUF'])('%s is a copy', name => {
        expect(isRepackagedCopy({ name })).toBe(true);
    });
    it.each(['Claude Opus 5', 'Qwen3-8B', 'quantum-chat', 'bitnet-b1.58', 'GPT-4o mini'])('%s is not', name => {
        expect(isRepackagedCopy({ name })).toBe(false);
    });
});
