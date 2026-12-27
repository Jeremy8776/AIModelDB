import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { Model } from '../types';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { flagByHand, unflagByHand } from '../utils/nsfwOverride';
import { useNSFWScan } from './useNSFWScan';

const plain = (id: string, over: Partial<Model> = {}) => model({ id, name: 'Landscape Painter', provider: 'Acme', ...over });

describe('useNSFWScan', () => {
    it('keeps decisions made by hand, and patches the current record', async () => {
        const byHand = flagByHand(plain('hand-flagged'));
        const cleared = unflagByHand(plain('hand-cleared', { name: 'Nude Lipstick' }));
        const falsePositive = plain('false-positive', { isNSFWFlagged: true });
        const missed = plain('missed', { name: 'Hentai Maker' });
        const models = [byHand, cleared, falsePositive, missed];
        const setModels = vi.fn();
        const addConsoleLog = vi.fn();
        renderHook(() => useNSFWScan({ models, isLoading: false, customNSFWKeywords: [], setModels, addConsoleLog }));

        await waitFor(() => expect(setModels).toHaveBeenCalledTimes(1));
        const update = setModels.mock.calls[0][0] as (prev: Model[]) => Model[];
        // The user edited one of them while the scan ran.
        const current = [byHand, cleared, falsePositive, { ...missed, description: 'just edited' }];
        const next = update(current);
        expect(next[0]).toBe(byHand);
        expect(next[1]).toBe(cleared);
        expect(next[2].isNSFWFlagged).toBe(false);
        expect(next[3]).toMatchObject({ isNSFWFlagged: true, tags: ['nsfw'], description: 'just edited' });
    });
});
