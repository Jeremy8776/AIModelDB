/** The list state that the MCP and Skills tabs share, and the selection that all tabs share. */
import { useCallback, useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UndoToastData } from '../components/toasts/UndoToast';
import { server, skill } from '../services/mcp/agentFixtures.test-utils';
import type { MCPServer, Skill } from '../types';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../utils/confirmation';
import { useMcpListState } from './useMcpListState';
import { useSkillListState } from './useSkillListState';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));
const files = vi.hoisted(() => ({ exportRecords: vi.fn() }));
vi.mock('../services/exportService', () => files);

let request: ConfirmationRequest | undefined;
let undo: UndoToastData | null = null;
const onQuestion = (e: Event) => { request = (e as CustomEvent).detail; };
const feedback = { setUndoToast: (toast: UndoToastData | null) => { undo = toast; }, addConsoleLog: () => { } };

beforeEach(() => {
    request = undefined;
    undo = null;
    window.addEventListener(SHOW_CONFIRMATION_EVENT, onQuestion);
});
afterEach(() => window.removeEventListener(SHOW_CONFIRMATION_EVENT, onQuestion));

const numbered = (count: number) => Array.from({ length: count }, (_, i) => server({ id: `s${i}`, name: `server ${String(i).padStart(3, '0')}` }));

function mountServers(initial: MCPServer[]) {
    const { result, rerender } = renderHook(({ query }) => {
        const [servers, setServers] = useState(initial);
        const deleteServers = useCallback((gone: MCPServer[]) => setServers(list => list.filter(s => !gone.includes(s))), []);
        const restoreServers = useCallback((back: MCPServer[]) => setServers(list => [...list, ...back]), []);
        return { ...useMcpListState({ servers, deleteServers, restoreServers }, { query, feedback }), setServers, stored: servers.map(s => s.id) };
    }, { initialProps: { query: '' } });
    return { result, rerender };
}

describe('the list of a tab', () => {
    it('starts at page 1 again for another search, filter or order, and not for another favourite', () => {
        const { result, rerender } = mountServers(numbered(250));
        const toPage3 = () => act(() => result.current.setPage(3));
        toPage3();
        expect(result.current.pageItems).toHaveLength(50);
        act(() => result.current.setServers(list => list.map(s => (s.id === 's9' ? { ...s, isFavorite: true } : s))));
        expect(result.current.page).toBe(3);

        rerender({ query: 'server' });
        expect(result.current.page).toBe(1);
        toPage3();
        act(() => result.current.sort.setSort('name', 'desc'));
        expect(result.current.page).toBe(1);
        toPage3();
        act(() => result.current.setFilters({ hasRemotesOnly: true }));
        expect(result.current).toMatchObject({ page: 1, hasFilters: true });
        act(() => result.current.clearFilters());
        expect(result.current.hasFilters).toBe(false);
    });

    it('shows the open record as it is stored now, closes on a second click and when it is gone', () => {
        const [one, two] = numbered(2);
        const { result } = mountServers([one, two]);
        act(() => result.current.toggleOpen(one));
        act(() => result.current.setServers([{ ...one, description: 'new' }, two]));
        expect(result.current.openRecord?.description).toBe('new');
        act(() => result.current.toggleOpen(one));
        expect(result.current.openRecord).toBeNull();
        act(() => result.current.toggleOpen(two));
        act(() => result.current.setServers([one]));
        expect(result.current.openRecord).toBeNull();
    });
});

describe('the selection of a tab', () => {
    it('keeps what was picked on other pages when a whole page is selected and cleared', () => {
        const { result } = mountServers(numbered(150));
        act(() => result.current.selection.select(result.current.pageItems[0], true));
        const first = result.current.pageItems[0].id;
        act(() => result.current.setPage(2));
        act(() => result.current.selection.selectPage(true));
        expect(result.current.selection.selected).toHaveLength(51);
        act(() => result.current.selection.selectPage(false));
        expect(result.current.selection.selected.map(s => s.id)).toEqual([first]);
    });

    it('asks, deletes the servers, and puts them back with undo', () => {
        const { result } = mountServers(numbered(3));
        act(() => result.current.selection.selectPage(true));
        act(() => result.current.selection.deleteSelected(result.current.filtered));
        expect(request).toMatchObject({ type: 'danger', title: 'Are you sure you want to delete 3 selected MCP servers?', message: undefined });
        expect(result.current.stored).toHaveLength(3);

        act(() => request?.onConfirm());
        expect(result.current.stored).toEqual([]);
        expect(result.current.selection.selected).toEqual([]);
        expect(undo?.message).toBe('Deleted 3 MCP servers');
        act(() => undo?.onUndo());
        expect([...result.current.stored].sort()).toEqual(['s0', 's1', 's2']);
    });

    it('says how many of them the search hides, and can leave those alone', () => {
        const { result, rerender } = mountServers(numbered(3));
        act(() => result.current.selection.selectPage(true));
        rerender({ query: '001' });
        act(() => result.current.selection.deleteSelected(result.current.filtered));
        expect(request?.message).toContain('hide 2 of them');
        act(() => request?.alternative?.onConfirm());
        expect(undo?.message).toBe('Deleted "server 001"');
        expect(result.current.stored).toEqual(['s0', 's2']);
    });

    it('does not count a record that something else removed', () => {
        const { result } = mountServers(numbered(3));
        act(() => result.current.selection.selectPage(true));
        act(() => result.current.setServers(list => list.slice(1)));
        expect(result.current.selection.selected).toHaveLength(2);
    });

    it('works the same for skills, and saves them in a file that Import reads', () => {
        const stored = [skill({ id: 'a', name: 'alpha' }), skill({ id: 'b', name: 'beta' })];
        const deleteSkills = vi.fn<(gone: Skill[]) => void>();
        const store = { skills: stored, deleteSkills, restoreSkills: vi.fn() };
        const { result } = renderHook(() => useSkillListState(store, { query: '', feedback }));
        act(() => result.current.selection.selectPage(true));
        act(() => result.current.selection.exportSelected());
        expect(files.exportRecords).toHaveBeenCalledWith({ skills: stored });
        act(() => result.current.selection.deleteSelected(stored));
        act(() => request?.onConfirm());
        expect(deleteSkills).toHaveBeenCalledWith(stored);
        expect(undo?.message).toBe('Deleted 2 skills');
    });
});
