import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { commercialUseOf, licenseInfoFrom } from '../services/api/utils/license-utils';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Model } from '../types';
import { applyModelEdit } from '../utils/recordEdits';
import { ModelEditor } from './ModelEditor';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

function open(record: Model) {
    const onSave = vi.fn<(m: Model) => void>();
    const { container } = render(<ModelEditor model={record} isOpen onClose={() => { }} onSave={onSave} />);
    const field = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    const save = () => {
        fireEvent.click(screen.getByText('modelEditor.saveChanges'));
        return onSave.mock.calls[0][0];
    };
    return { field, save, type: (name: string, value: string) => fireEvent.change(field(name), { target: { value } }) };
}

const record = model({ id: 'a', provider: 'Acme', domain: 'LLM', tags: ['chat'], downloads: 10, release_date: '2024-05-01' });

describe('ModelEditor', () => {
    it('opens a record whose dates are not dates, and keeps their text', () => {
        const broken = { ...record, release_date: 'Unknown', updated_at: 'Q3 2024 or so' };
        const { field, save } = open(broken);
        expect(field('release_date').value).toBe('');
        expect(save()).toMatchObject({ release_date: 'Unknown', updated_at: 'Q3 2024 or so' });
    });

    it('lets a second tag be typed', () => {
        const { field, type, save } = open(record);
        type('tags', 'chat,');
        expect(field('tags').value).toBe('chat,');
        type('tags', 'chat, long con');
        expect(field('tags').value).toBe('chat, long con');
        type('tags', 'chat, long context');
        expect(save().tags).toEqual(['chat', 'long context']);
    });

    it('stores a download count as a number', () => {
        const { type, save } = open(record);
        type('downloads', '1200');
        expect(save().downloads).toBe(1200);
    });

    it('stores an empty download count as unknown', () => {
        const { type, save } = open(record);
        type('downloads', '');
        expect(save().downloads).toBeNull();
    });

    it('counts a licence term that the user sets for a licence the app does not know', () => {
        const { field, save } = open({ ...record, license: licenseInfoFrom('House licence') });
        fireEvent.click(field('license.commercial_use'));
        const { license } = save();
        expect(commercialUseOf(license)).toBe(true);
    });

    it('marks only the changed fields, so a sync in the meantime survives the save', () => {
        const { type, save } = open(record);
        type('provider', 'Mine');
        const edited = save();
        expect(edited.editedFields).toEqual(['provider']);
        const synced = { ...record, downloads: 9999, description: 'new text' };
        expect(applyModelEdit(synced, record, edited)).toMatchObject({ provider: 'Mine', downloads: 9999, description: 'new text' });
    });
});
