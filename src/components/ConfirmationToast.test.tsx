import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConfirmationToast } from './ConfirmationToast';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

const base = { isOpen: true, title: 'Delete everything?', confirmText: 'Delete all' };

describe('ConfirmationToast', () => {
    it('a danger question has Cancel with the focus, and Escape cancels', () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        render(<ConfirmationToast {...base} type="danger" onConfirm={onConfirm} onCancel={onCancel} />);
        expect(document.activeElement).toBe(screen.getByText('common.cancel'));
        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('a notice of an error keeps its single button', () => {
        render(<ConfirmationToast {...base} type="error" onConfirm={() => { }} onCancel={() => { }} />);
        expect(screen.queryByText('common.cancel')).toBeNull();
        expect(screen.getAllByRole('button')).toHaveLength(1);
    });

    it('offers the narrower choice when there is one', () => {
        const narrower = vi.fn();
        render(<ConfirmationToast {...base} type="danger" onConfirm={() => { }} onCancel={() => { }} alternative={{ text: 'Only 2', onConfirm: narrower }} />);
        fireEvent.click(screen.getByText('Only 2'));
        expect(narrower).toHaveBeenCalledTimes(1);
    });
});
