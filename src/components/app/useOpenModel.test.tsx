import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import type { Model } from '../../types';
import { useOpenModel } from './useOpenModel';

const a = model({ id: 'a', name: 'Alpha' });

function mount() {
    const setTriggerElement = vi.fn();
    const { result } = renderHook(() => {
        const [models, setModels] = useState([a]);
        const [open, setOpen] = useState<Model | null>(a);
        return { live: useOpenModel(models, { open, setOpen, setTriggerElement }), open, setModels };
    });
    return result;
}

describe('useOpenModel', () => {
    it('shows the record as it is in the list now', () => {
        const result = mount();
        act(() => result.current.setModels([{ ...a, description: 'from the last sync' }]));
        expect(result.current.live?.description).toBe('from the last sync');
    });

    it('closes when the record is gone', () => {
        const result = mount();
        act(() => result.current.setModels([]));
        expect(result.current.live).toBeNull();
        expect(result.current.open).toBeNull();
    });
});
