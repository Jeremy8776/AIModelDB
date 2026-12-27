import { useState } from 'react';
import { Model } from '../types';
import { mergeRecords } from '../utils/mergeLogic';
import { applyModelEdit, insertById } from '../utils/recordEdits';
import { useIgnoreList } from './useIgnoreList';

export function useModelCRUD(setModels: React.Dispatch<React.SetStateAction<Model[]>>) {
    const [selectedModelForEdit, setSelectedModelForEdit] = useState<Model | null>(null);
    const [showModelEditor, setShowModelEditor] = useState(false);
    const { restore } = useIgnoreList('ignoredModels');

    // Function to add a new model
    const addModel = (model: Model) => {
        restore([model]);
        setModels(prev => insertById(prev, [model], mergeRecords));
    };

    // Function to update a model
    const updateModel = (updatedModel: Model) => {
        setModels(prev =>
            prev.map(model => model.id === updatedModel.id ? updatedModel : model)
        );
    };

    // Function to delete a model
    const deleteModel = (modelId: string) => {
        setModels(prev => prev.filter(model => model.id !== modelId));
    };

    // Functions for model editing
    const openModelEditor = (model: Model) => {
        setSelectedModelForEdit(model);
        setShowModelEditor(true);
    };

    const closeModelEditor = () => {
        setSelectedModelForEdit(null);
        setShowModelEditor(false);
    };

    const saveModelEdit = (editedModel: Model) => {
        const opened = selectedModelForEdit;
        // Only the fields the user changed: a sync may have updated the rest while the editor was open.
        setModels(prev => prev.map(model => {
            if (model.id !== editedModel.id) return model;
            return opened?.id === editedModel.id ? applyModelEdit(model, opened, editedModel) : editedModel;
        }));
        closeModelEditor();
    };

    return {
        addModel,
        updateModel,
        deleteModel,
        selectedModelForEdit,
        showModelEditor,
        openModelEditor,
        closeModelEditor,
        saveModelEdit
    };
}
