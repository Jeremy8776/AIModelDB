import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { isDialogOpen } from '../hooks/shortcutGuard';
import { DatabaseErrorScreen } from './DatabaseErrorScreen';

const backup = { id: 'snap', timestamp: Date.parse('2026-12-31T10:00:00Z'), dateStr: '', modelCount: 12145, description: '', sizeBytes: 0 };

describe('DatabaseErrorScreen', () => {
    it('blocks the app shortcuts and asks before it replaces anything', () => {
        const startEmpty = vi.fn();
        render(<DatabaseErrorScreen lists={[{ name: 'Skills', error: 'unreadable', startEmpty }]} onRestore={vi.fn()} />);
        expect(isDialogOpen()).toBe(true);
        fireEvent.click(screen.getByText('Start with an empty list'));
        expect(startEmpty).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('Replace with an empty list'));
        expect(startEmpty).toHaveBeenCalledTimes(1);
    });

    it('offers the backup, and says so when that cannot be read either', async () => {
        const onRestore = vi.fn().mockResolvedValue(false);
        render(<DatabaseErrorScreen lists={[{ name: 'Models', error: 'x', startEmpty: vi.fn() }]} backup={backup} onRestore={onRestore} />);
        fireEvent.click(screen.getByText(/12,145/));
        expect(onRestore).toHaveBeenCalledWith('snap');
        await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    });
});
