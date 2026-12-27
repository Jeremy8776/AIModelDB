import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Model } from '../types';
import { applyFutureDateTags, matchExistingIndex, mergeRecords, performMergeBatch } from './mergeLogic';
import { ModelMatchIndex } from './modelMatch';
import { knownIds } from './recordIds';

const DOCS = 'https://docs.example.com/models';
const claude = (id: string, name: string) => model({ id: `anthropic:${id}`, name, provider: 'Anthropic', source: 'Anthropic', url: DOCS, repo: null });

describe('records that share a page', () => {
    it('keeps every model of one source apart, also on the next sync', () => {
        const list = [claude('opus', 'Claude Opus'), claude('sonnet', 'Claude Sonnet'), claude('haiku', 'Claude Haiku')];
        const first = performMergeBatch([], list, false);
        expect(first.models).toHaveLength(3);
        const second = performMergeBatch(first.models, list, true);
        expect(second.added).toBe(0);
        expect(second.models.map(m => m.name)).toEqual(['Claude Opus', 'Claude Sonnet', 'Claude Haiku']);
    });

    it('still joins two sources that give the same page', () => {
        const other = model({ id: 'other', name: 'Different', source: 'HuggingFace', url: DOCS });
        expect(matchExistingIndex([claude('opus', 'Claude Opus')], other, false)).toBe(0);
    });

    it('gives the same answer from the index as from the plain scan', () => {
        const base: Model[] = [];
        const incoming = Array.from({ length: 200 }, (_, i) => model({
            id: `${['a', 'b', 'c'][i % 3]}:${i % 40}`, name: `Model ${i % 25}`, source: ['A', 'B', 'C'][i % 3],
            url: i % 2 ? `https://x.example/${i % 7}` : null, repo: i % 5 ? null : `https://github.com/o/r${i % 4}`,
        }));
        for (const inc of incoming) {
            const plain = matchExistingIndex(base, inc, true);
            expect(new ModelMatchIndex(base).find(base, inc, true)).toBe(plain);
            if (plain === -1) base.push(inc); else base[plain] = mergeRecords(base[plain], inc);
        }
        expect(performMergeBatch([], incoming, true).models).toEqual(base.map(m => applyFutureDateTags(m)));
    });
});

describe('ids merged into a record', () => {
    it('find the record again when name and page have changed', () => {
        const stored = mergeRecords(model({ id: 'a', source: 'A' }), model({ id: 'b', source: 'B' }));
        expect(knownIds(stored)).toEqual(['a', 'b']);
        const renamed = model({ id: 'b', source: 'B', name: 'Renamed', url: 'https://new.example', repo: null });
        expect(performMergeBatch([stored], [renamed], false)).toMatchObject({ added: 0, updated: 1 });
    });
});

describe('what a sync may not change', () => {
    it('keeps a favourite from either record', () => {
        expect(mergeRecords(model({ isFavorite: false }), model({ isFavorite: true })).isFavorite).toBe(true);
        expect(mergeRecords(model({ isFavorite: true }), model({ isFavorite: false })).isFavorite).toBe(true);
    });

    it('keeps the user\'s NSFW decision', () => {
        const safe = mergeRecords(model({ nsfwOverride: 'safe' }), model({ isNSFWFlagged: true, tags: ['nsfw', 'art'] }));
        expect(safe).toMatchObject({ nsfwOverride: 'safe', isNSFWFlagged: false });
        expect(safe.tags).toContain('art');
        expect(safe.tags).not.toContain('nsfw');
        expect(mergeRecords(model({ nsfwOverride: 'flagged' }), model({ isNSFWFlagged: false }))).toMatchObject({ nsfwOverride: 'flagged', isNSFWFlagged: true });
    });

    it('keeps a real date when the source sends text that is not one', () => {
        const stored = model({ release_date: '2025-03-01', updated_at: '2025-04-01' });
        const merged = mergeRecords(stored, model({ release_date: 'Unknown', updated_at: 'Unknown' }));
        expect(merged).toMatchObject({ release_date: '2025-03-01', updated_at: '2025-04-01' });
        expect(mergeRecords(model({ release_date: 'Unknown' }), stored).release_date).toBe('2025-03-01');
    });
});

describe('release tags', () => {
    const waiting = model({ release_date: '2026-06-01', tags: ['unreleased', 'future-release', 'chat'] });

    it('go once the date has passed, and come back only for a future date', () => {
        expect(applyFutureDateTags(waiting, new Date('2026-07-01')).tags).toEqual(['chat']);
        expect(applyFutureDateTags(waiting, new Date('2026-05-01'))).toBe(waiting);
        expect(applyFutureDateTags(model({ release_date: '2026-06-01', tags: [] }), new Date('2026-05-01')).tags).toEqual(['unreleased', 'future-release']);
    });

    it('are left alone when the user edited the tags', () => {
        const edited = { ...waiting, editedFields: ['tags'] };
        expect(applyFutureDateTags(edited, new Date('2026-07-01'))).toBe(edited);
    });
});
