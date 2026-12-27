import { describe, expect, it } from 'vitest';
import type { Model } from '../../types';
import { model } from '../mcp/agentFixtures.test-utils';
import { approveFlaggedModels, denyFlaggedModels, withdrawBlockedModels } from './flaggedModels';

const ids = (models: Model[]) => models.map(m => m.id);

describe('denyFlaggedModels', () => {
    it('removes a stored copy and returns every id to ignore', () => {
        const stored = [model({ id: 'a', name: 'A' }), model({ id: 'b', name: 'B', url: 'https://x.test/b' })];
        const result = denyFlaggedModels(stored, [
            model({ id: 'a', name: 'A' }),
            model({ id: 'other-id', name: 'B again', url: 'https://x.test/b', source: 'openrouter' }),
            model({ id: 'never-stored', name: 'C' }),
        ]);
        expect(result.models).toEqual([]);
        expect(result.ignoredIds.sort()).toEqual(['a', 'b', 'never-stored', 'other-id']);
    });

    it('ignores every id of a record that was merged from several sources', () => {
        const merged = { ...model({ id: 'a' }), mergedIds: ['a-from-b'] };
        expect(denyFlaggedModels([merged], [model({ id: 'a-from-b' })])).toEqual({ models: [], ignoredIds: ['a-from-b', 'a'] });
    });

    it('does not delete on a name match alone', () => {
        const stored = [model({ id: 'a', name: 'Same Long Name' })];
        expect(denyFlaggedModels(stored, [model({ id: 'z', name: 'Same Long Name' })]).models).toBe(stored);
    });
});

describe('approveFlaggedModels', () => {
    it('stores the model as the user\'s own "safe" decision, without review notes', () => {
        const flagged = { ...model({ id: 'n', name: 'Nude Shades', tags: ['nsfw', 'x'], isNSFWFlagged: true }), _nsfwCheck: {}, _filteredReason: 'r' };
        const [added] = approveFlaggedModels([], [flagged]);
        expect(added).toMatchObject({ id: 'n', nsfwOverride: 'safe', isNSFWFlagged: false, tags: ['x'] });
        expect(added).not.toHaveProperty('_nsfwCheck');
        expect(added).not.toHaveProperty('_filteredReason');
    });

    it('updates the stored copy and leaves other records alone', () => {
        const twin1 = model({ id: 't1', name: 'Twin Model Name' });
        const twin2 = model({ id: 't2', name: 'Twin Model Name' });
        const stored = [twin1, twin2, model({ id: 'n', name: 'Nude Shades', isNSFWFlagged: true, isFavorite: true, tags: ['nsfw'] })];
        const next = approveFlaggedModels(stored, [model({ id: 'n', name: 'Nude Shades', tags: ['nsfw'] })]);
        expect(ids(next)).toEqual(['t1', 't2', 'n']);
        expect(next[0]).toBe(twin1);
        expect(next[2]).toMatchObject({ nsfwOverride: 'safe', isNSFWFlagged: false, isFavorite: true, tags: [] });
    });
});

describe('withdrawBlockedModels', () => {
    it('takes back only what this sync added', () => {
        const stored = [
            model({ id: 'before', name: 'Blocked Model Name' }),
            model({ id: 'added', name: 'Blocked Model Name' }),
            model({ id: 'fine', name: 'Something Else' }),
        ];
        const next = withdrawBlockedModels(stored, [model({ id: 'other-source-id', name: 'Blocked Model Name' })], new Set(['before']));
        expect(ids(next)).toEqual(['before', 'fine']);
    });
});
