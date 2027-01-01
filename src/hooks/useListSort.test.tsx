import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useListSort } from './useListSort';

const KEYS = ['name', 'date'] as const;
const getItem = vi.mocked(localStorage.getItem);
const setItem = vi.mocked(localStorage.setItem);

const mount = (query = '') => renderHook(({ q }) => useListSort('models', KEYS, { key: 'date', direction: 'desc' }, q), { initialProps: { q: query } });

beforeEach(() => {
    getItem.mockReset();
    setItem.mockReset();
});

describe('useListSort', () => {
    it('puts the best match first while the search has words, then goes back', () => {
        const { result, rerender } = mount();
        expect(result.current.sortKey).toBe('date');
        rerender({ q: 'llama' });
        expect(result.current.sortKey).toBe('match');
        rerender({ q: 'license:mit' }); // a filter has no better or worse match
        expect(result.current.sortKey).toBe('date');
    });

    it('keeps an order that the user picks during a search until the search is empty', () => {
        const { result, rerender } = mount('llama');
        act(() => result.current.setSort('name', 'asc'));
        rerender({ q: 'llama 3' });
        expect(result.current.sortKey).toBe('name');
        rerender({ q: '' });
        rerender({ q: 'qwen' });
        expect(result.current.sortKey).toBe('match');
    });

    it('lets the user go back to the best match', () => {
        const { result } = mount('llama');
        act(() => result.current.setSort('name', 'asc'));
        act(() => result.current.setSort('match', 'desc'));
        expect(result.current.sortKey).toBe('match');
    });

    it('remembers the order, and ignores a saved one that this version does not have', () => {
        const { result } = mount();
        act(() => result.current.setSort('name', 'asc'));
        expect(setItem).toHaveBeenCalledWith('aiModelDB_sort_models', '{"key":"name","direction":"asc"}');
        getItem.mockReturnValue('{"key":"name","direction":"asc"}');
        expect(mount().result.current).toMatchObject({ sortKey: 'name', sortDirection: 'asc' });
        getItem.mockReturnValue('{"key":"gone","direction":"asc"}');
        expect(mount().result.current).toMatchObject({ sortKey: 'date', sortDirection: 'desc' });
    });
});
