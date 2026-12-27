import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ClearAppData } from './ClearAppData';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));

describe('ClearAppData', () => {
    beforeEach(() => vi.mocked(localStorage.removeItem).mockClear());

    it('asks before it removes the settings, with the focus on Cancel', () => {
        render(<ClearAppData />);
        fireEvent.click(screen.getByText('Clear app data and restart'));
        expect(localStorage.removeItem).not.toHaveBeenCalled();
        expect(screen.getByRole('alertdialog')).toHaveTextContent('API keys');
        expect(document.activeElement).toBe(screen.getByText('common.cancel'));

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(localStorage.removeItem).not.toHaveBeenCalled();
    });

    it('removes them after a yes', () => {
        vi.spyOn(console, 'error').mockImplementation(() => { }); // jsdom cannot reload
        render(<ClearAppData />);
        fireEvent.click(screen.getByText('Clear app data and restart'));
        fireEvent.click(screen.getByText('Delete and restart'));
        expect(localStorage.removeItem).toHaveBeenCalledWith('aiModelDB_settings');
    });
});
