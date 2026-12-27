import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { FlaggedModelsModal } from './FlaggedModelsModal';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

describe('FlaggedModelsModal', () => {
    it('Escape leaves the edit panel first, then the dialog', () => {
        const onClose = vi.fn();
        const noop = () => { };
        render(<FlaggedModelsModal flagged={[model({ id: 'a' })]} isOpen onApprove={noop} onDeny={noop} onEdit={noop} onClose={onClose} addConsoleLog={noop} />);
        fireEvent.click(screen.getByText('common.edit'));
        expect(screen.getByText('flagged.editModelDetails')).toBeInTheDocument();

        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('flagged.editModelDetails')).toBeNull();
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
