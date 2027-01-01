import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

const props = {
    query: '', onQueryChange: () => {}, suggest: () => [], onOpenResult: () => {}, searchRef: createRef<HTMLInputElement>(), isSyncing: true,
    onSync: () => {}, onAddModel: () => {}, onImport: () => {}, onSettings: () => {}, theme: 'dark' as const,
};

describe('Header cancel button', () => {
    it('shows only while a sync can be cancelled, and cancels it', () => {
        const onCancelSync = vi.fn();
        const { rerender } = render(<Header {...props} />);
        expect(screen.queryByTitle(/Stop the sync|cancelSyncHint/)).toBeNull();
        rerender(<Header {...props} onCancelSync={onCancelSync} />);
        fireEvent.click(screen.getByTitle(/Stop the sync|cancelSyncHint/));
        expect(onCancelSync).toHaveBeenCalledTimes(1);
    });
});
