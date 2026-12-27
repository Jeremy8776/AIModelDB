import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FlagReasonModal } from './FlagReasonModal';

describe('FlagReasonModal', () => {
    it('passes on an empty keyword when the user gives none, not a placeholder', () => {
        const onConfirm = vi.fn();
        render(<FlagReasonModal isOpen onClose={() => {}} onConfirm={onConfirm} modelName="X" />);
        fireEvent.click(screen.getByText('Flag Model'));
        expect(onConfirm).toHaveBeenCalledWith('');
    });
});
