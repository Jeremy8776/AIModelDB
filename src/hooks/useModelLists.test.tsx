/** Direct changes to the model list: delete, undo, add, edit and import, with the ignore list. */
import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSettings } from '../context/SettingsContext';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Model } from '../types';
import { mergeRecords } from '../utils/mergeLogic';
import { settingsWrapper } from './settings.test-utils';
import { useModelCRUD } from './useModelCRUD';
import { useModelMerge } from './useModelMerge';
import { useModelSelection } from './useModelSelection';

function mount(stored: Model[], ignoredModels: string[] = []) {
    const { Wrapper, live } = settingsWrapper({ ignoredModels });
    const undo: (() => void)[] = [];
    const { result } = renderHook(() => {
        const [models, setModels] = useState(stored);
        const { settings, saveSettings } = useSettings();
        const selection = useModelSelection({
            models, pageItems: models, setModels, settings, saveSettings, addConsoleLog: () => { },
            setUndoToast: toast => { if (toast) undo.push(toast.onUndo); },
        });
        return { models, setModels, selection, crud: useModelCRUD(setModels), merge: useModelMerge(models, setModels) };
    }, { wrapper: Wrapper });
    return { result, live, undo, ids: () => result.current.models.map(m => m.id) };
}

const PAGE = 'https://docs.example.com';
const a = model({ id: 'a', name: 'Same Name Model', url: PAGE });
const b = model({ id: 'b', name: 'Same Name Model', url: PAGE });

describe('delete and undo', () => {
    it('ignores ids, not the shared page, and every id that was merged in', async () => {
        const merged = mergeRecords(a, model({ id: 'a2', source: 'Other' }));
        const { result, live } = mount([merged, b]);
        await act(async () => result.current.selection.handleUndoableDelete([merged]));
        expect(live.current.ignoredModels).toEqual(['a', 'a2']);
    });

    it('puts back exactly what was deleted and keeps a later delete ignored', async () => {
        const c = model({ id: 'c', name: 'Other Model' });
        const { result, live, undo, ids } = mount([a, b, c], [PAGE]);
        await act(async () => result.current.selection.handleUndoableDelete([b]));
        await act(async () => result.current.selection.handleUndoableDelete([c]));
        expect(live.current.ignoredModels).toEqual([PAGE, 'b', 'c']);
        await act(async () => undo[0]());
        expect(ids()).toEqual(['a', 'b']);
        expect(live.current.ignoredModels).toEqual(['c']); // the old URL entry goes with the record
    });

    it('does not lose one of two deletes made before Settings has saved', async () => {
        const { result, live } = mount([a, b]);
        await act(async () => {
            result.current.selection.handleUndoableDelete([a]);
            result.current.selection.handleUndoableDelete([b]);
        });
        expect(live.current.ignoredModels).toEqual(['a', 'b']);
    });
});

describe('add, import and edit', () => {
    it('adds a model without joining others in the list', async () => {
        const { result, live, ids } = mount([a], ['b']);
        await act(async () => result.current.crud.addModel(b));
        expect(ids()).toEqual(['a', 'b']);
        expect(live.current.ignoredModels).toEqual([]);
    });

    it('clears the ignore entry of an imported model', async () => {
        const { result, live, ids } = mount([], ['a', 'x']);
        await act(async () => result.current.merge.importModels([a]));
        expect(ids()).toEqual(['a']);
        expect(live.current.ignoredModels).toEqual(['x']);
    });

    it('saves the edited field and keeps a change that arrived while the editor was open', async () => {
        const { result } = mount([a]);
        act(() => result.current.crud.openModelEditor(result.current.models[0]));
        act(() => result.current.setModels(prev => prev.map(m => ({ ...m, downloads: 9999, isFavorite: true }))));
        act(() => result.current.crud.saveModelEdit({ ...a, description: 'mine', editedFields: ['description'] }));
        expect(result.current.models[0]).toMatchObject({ description: 'mine', downloads: 9999, isFavorite: true, editedFields: ['description'] });
        expect(result.current.crud.showModelEditor).toBe(false);
    });
});
