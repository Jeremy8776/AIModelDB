import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { applyScanResults, cleanNsfwKeywords, flagByHand, unflagByHand } from './nsfwOverride';
import { detectNSFW } from './nsfw';

describe('hand decisions', () => {
    it('sets flag, tag and decision together, and clears them together', () => {
        const flagged = flagByHand(model({ tags: ['a'] }));
        expect(flagged).toMatchObject({ isNSFWFlagged: true, nsfwOverride: 'flagged', tags: ['a', 'nsfw'] });
        expect(unflagByHand(flagged)).toMatchObject({ isNSFWFlagged: false, nsfwOverride: 'safe', tags: ['a'] });
        expect(unflagByHand(model({ tags: ['NSFW'] })).tags).toEqual([]);
    });
});

describe('applyScanResults', () => {
    it('changes only flag and tag, on the current record, and skips decided ones', () => {
        const edited = model({ id: 'a', description: 'edited during the scan' });
        const decided = unflagByHand(model({ id: 'b' }));
        const other = model({ id: 'c' });
        const next = applyScanResults([edited, decided, other], new Map([['a', true], ['b', true]]));
        expect(next[0]).toEqual({ ...edited, isNSFWFlagged: true, tags: ['nsfw'] });
        expect(next[1]).toBe(decided);
        expect(next[2]).toBe(other);
    });
});

describe('custom keywords', () => {
    it('drops blanks and the old placeholder', () => {
        expect(cleanNsfwKeywords(['', '  ', '[visual-content]', 'word'])).toEqual(['word']);
        expect(cleanNsfwKeywords(undefined)).toEqual([]);
    });

    it('means a stored placeholder no longer flags a "visual-content" tag', () => {
        const plain = model({ name: 'Plain Name', provider: 'Acme', tags: ['visual-content'] });
        expect(detectNSFW(plain, ['[visual-content]']).isNSFW).toBe(false);
        expect(detectNSFW(plain, ['']).isNSFW).toBe(false);
    });
});
