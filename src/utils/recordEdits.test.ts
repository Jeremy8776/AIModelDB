import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { mergeRecords } from './mergeLogic';
import { applyModelEdit, insertById } from './recordEdits';

describe('insertById', () => {
    it('adds a record without joining it to one with the same name and page', () => {
        const stored = model({ id: 'a', name: 'Same', url: 'https://x.example' });
        const restored = model({ id: 'b', name: 'Same', url: 'https://x.example' });
        expect(insertById([stored], [restored], mergeRecords)).toEqual([stored, restored]);
    });

    it('joins a record that a sync brought back meanwhile, and keeps the user\'s flags', () => {
        const [only, ...rest] = insertById([model({ id: 'a' })], [model({ id: 'a', isFavorite: true })], mergeRecords);
        expect(rest).toEqual([]);
        expect(only.isFavorite).toBe(true);
    });
});

describe('applyModelEdit', () => {
    it('saves the changed fields and keeps what changed elsewhere', () => {
        const opened = model({ description: 'old', downloads: 1, isFavorite: false, editedFields: ['name'] });
        const current = { ...opened, downloads: 500, isFavorite: true };
        const edited = { ...opened, description: 'new', editedFields: ['name', 'description'] };
        const saved = applyModelEdit(current, opened, edited);
        expect(saved).toMatchObject({ description: 'new', downloads: 500, isFavorite: true });
        expect(saved.editedFields).toEqual(['name', 'description']);
    });

    it('can clear a field', () => {
        const opened = model({ parameters: '7B' });
        expect(applyModelEdit(opened, opened, { ...opened, parameters: undefined }).parameters).toBeUndefined();
    });
});
