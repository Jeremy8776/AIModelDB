/** Bulk delete when a filter hides part of the selection. */
import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettings } from '../context/SettingsContext';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../utils/confirmation';
import { settingsWrapper } from './settings.test-utils';
import { useModelSelection } from './useModelSelection';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

const all = ['a', 'b', 'c'].map(id => model({ id, name: `Model ${id}` }));
let request: ConfirmationRequest | undefined;
const onQuestion = (e: Event) => { request = (e as CustomEvent).detail; };

beforeEach(() => {
    request = undefined;
    window.addEventListener(SHOW_CONFIRMATION_EVENT, onQuestion);
});
afterEach(() => window.removeEventListener(SHOW_CONFIRMATION_EVENT, onQuestion));

function mountWithAllSelected() {
    const { Wrapper } = settingsWrapper({ ignoredModels: [] });
    const { result } = renderHook(() => {
        const [models, setModels] = useState(all);
        const { settings, saveSettings } = useSettings();
        const selection = useModelSelection({
            models, pageItems: models, setModels, settings, saveSettings, addConsoleLog: () => { }, setUndoToast: () => { },
        });
        return { ids: models.map(m => m.id), selection };
    }, { wrapper: Wrapper });
    act(() => result.current.selection.handleSelectAll(true));
    return result;
}

describe('bulk delete', () => {
    it('says how many are hidden and can delete only the shown ones', () => {
        const result = mountWithAllSelected();
        act(() => result.current.selection.handleBulkDelete([all[0], all[1]]));
        expect(request?.type).toBe('danger');
        expect(request?.message).toContain('hide 1 of them');
        expect(request?.confirmText).toBe('Delete all 3');

        act(() => request?.alternative?.onConfirm());
        expect(result.current.ids).toEqual(['c']);
        expect([...result.current.selection.selectedIds]).toEqual(['c']);
    });

    it('asks the plain question when nothing is hidden', () => {
        const result = mountWithAllSelected();
        act(() => result.current.selection.handleBulkDelete(all));
        expect(request?.message).toBeUndefined();
        expect(request?.alternative).toBeUndefined();
        act(() => request?.onConfirm());
        expect(result.current.ids).toEqual([]);
    });

    it('has no "only the shown" choice when a filter hides them all', () => {
        const result = mountWithAllSelected();
        act(() => result.current.selection.handleBulkDelete([]));
        expect(request?.message).toContain('hide 3 of them');
        expect(request?.alternative).toBeUndefined();
    });
});
