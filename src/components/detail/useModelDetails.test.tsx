import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import { useModelDetails } from './useModelDetails';

const replies = vi.hoisted(() => new Map<string, (value: unknown) => void>());
vi.mock('../../services/api/fetchers/huggingface-details', () => ({
    fetchHuggingFaceDetails: (id: string) => new Promise(resolve => replies.set(id, resolve)),
}));

const slow = model({ id: 'slow', source: 'HuggingFace' });
const quick = model({ id: 'quick', source: 'HuggingFace' });

describe('useModelDetails', () => {
    it('drops a late reply for the model that was open before', async () => {
        const { result, rerender } = renderHook(({ open }) => useModelDetails(open), { initialProps: { open: slow } });
        rerender({ open: quick });

        await act(async () => replies.get('slow')!({ images: ['slow.png'] }));
        expect(result.current.modelDetails).toBeNull();
        expect(result.current.loadingDetails).toBe(true); // the second request still runs

        await act(async () => replies.get('quick')!({ images: ['quick.png'] }));
        expect(result.current.modelDetails?.images).toEqual(['quick.png']);
        expect(result.current.loadingDetails).toBe(false);
    });
});
