/** The selected models (see useRecordSelection), with the ignore list and the model export. */
import { useCallback } from 'react';
import { exportModels } from '../services/exportService';
import type { Settings } from '../context/SettingsContext';
import type { Model } from '../types';
import { mergeRecords } from '../utils/mergeLogic';
import { insertById } from '../utils/recordEdits';
import { useIgnoreList } from './useIgnoreList';
import { useRecordSelection, type Feedback } from './useRecordSelection';

interface ModelSelectionOptions extends Feedback {
    models: Model[];
    pageItems: Model[];
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    settings: Settings;
    saveSettings: (settings: Partial<Settings>) => void;
}

const save = (models: Model[]) => exportModels({ format: 'json', models });

export function useModelSelection({ models, pageItems, setModels, setUndoToast, addConsoleLog, settings, saveSettings }: ModelSelectionOptions) {
    const { ignore, restore } = useIgnoreList('ignoredModels', { settings, saveSettings });

    const remove = useCallback((doomed: Model[]) => {
        const ids = new Set(doomed.map(model => model.id));
        ignore(doomed);
        setModels(prev => prev.filter(model => !ids.has(model.id)));
    }, [ignore, setModels]);

    const putBack = useCallback((deleted: Model[]) => {
        restore(deleted);
        setModels(prev => insertById(prev, deleted, mergeRecords));
    }, [restore, setModels]);

    return useRecordSelection({ tab: 'models', records: models, pageItems, remove, putBack, save, setUndoToast, addConsoleLog });
}
