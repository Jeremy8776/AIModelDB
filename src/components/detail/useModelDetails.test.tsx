import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import { useModelDetails } from './useModelDetails';

const replies = vi.hoisted(() => new Map<string, (value: unknown) => void>());
vi.mock('../../services/api/fetchers/huggingface-details', () => ({
    fetchHuggingFaceDetails: (id: string) => new Promise(resolve => replies.set(id, resolve)),
}));

const slow = model({ id: 'acme/slow', source: 'HuggingFace' });
const quick = model({ id: 'acme/quick', source: 'HuggingFace' });

beforeEach(() => replies.clear());

describe('useModelDetails', () => {
    it('drops a late reply for the model that was open before', async () => {
        const { result, rerender } = renderHook(({ open }) => useModelDetails(open), { initialProps: { open: slow } });
        rerender({ open: quick });

        await act(async () => replies.get('acme/slow')!({ images: ['slow.png'] }));
        expect(result.current.modelDetails).toBeNull();
        expect(result.current.loadingDetails).toBe(true); // the second request still runs

        await act(async () => replies.get('acme/quick')!({ images: ['quick.png'] }));
        expect(result.current.modelDetails?.images).toEqual(['quick.png']);
        expect(result.current.loadingDetails).toBe(false);
    });

    it('asks Hugging Face for the repository, not for the id of another source', async () => {
        const merged = model({
            id: 'openrouter:deepseek/deepseek-v4-pro', source: 'HuggingFace, OpenRouter',
            url: 'https://openrouter.ai/deepseek/deepseek-v4-pro', repo: 'https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro',
        });
        const { result } = renderHook(() => useModelDetails(merged));
        expect([...replies.keys()]).toEqual(['deepseek-ai/DeepSeek-V4-Pro']);

        await act(async () => replies.get('deepseek-ai/DeepSeek-V4-Pro')!({ images: ['a.png'], description: 'About it' }));
        expect(result.current.modelDetails).toEqual({ images: ['a.png'], fullDescription: 'About it' });
    });

    it('sends nothing when no Hugging Face repository is known', () => {
        const { result } = renderHook(() => useModelDetails(model({ id: 'openrouter:acme/one', source: 'HuggingFace, OpenRouter' })));
        expect(replies.size).toBe(0);
        expect(result.current.loadingDetails).toBe(false);
    });
});
