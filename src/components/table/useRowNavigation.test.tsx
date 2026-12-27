import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRowNavigation } from './useRowNavigation';

const onOpenRow = vi.fn();
const onToggleRow = vi.fn();

function Table({ rowCount = 3, dialog = false, selectable = true }: { rowCount?: number; dialog?: boolean; selectable?: boolean }) {
    const row = useRowNavigation({ rowCount, scrollToRow: () => { }, onOpenRow, onToggleRow: selectable ? onToggleRow : undefined });
    return <>
        <output>{row}</output>
        <button>sort</button>
        <input aria-label="search" />
        {dialog && <div role="dialog" aria-modal="true" />}
    </>;
}
const press = (key: string, target: Element = document.body, init = {}) => fireEvent.keyDown(target, { key, ...init });
const row = () => screen.getByRole('status').textContent;

describe('useRowNavigation', () => {
    beforeEach(() => vi.clearAllMocks());

    it('moves, also with a held key, opens and selects', () => {
        render(<Table />);
        press('j');
        press('ArrowDown', document.body, { repeat: true });
        press('ArrowUp');
        expect(row()).toBe('0');
        press('Enter');
        press('x');
        press(' ');
        expect(onOpenRow).toHaveBeenCalledWith(0);
        expect(onOpenRow).toHaveBeenCalledTimes(1);
        expect(onToggleRow).toHaveBeenCalledTimes(2);
    });

    it('ignores every key while a dialog is open', () => {
        const { rerender } = render(<Table />);
        press('j');
        rerender(<Table dialog />);
        press('j');
        press('Enter');
        press('x');
        expect(row()).toBe('0');
        expect(onOpenRow).not.toHaveBeenCalled();
        expect(onToggleRow).not.toHaveBeenCalled();
    });

    it('leaves Enter and Space to a focused button', () => {
        render(<Table />);
        press('j');
        const button = screen.getByText('sort');
        button.focus();
        expect(press('Enter', button)).toBe(true);
        expect(press(' ', button)).toBe(true);
        expect(onOpenRow).not.toHaveBeenCalled();
        expect(onToggleRow).not.toHaveBeenCalled();
    });

    it('leaves Space to the page in a table without selection', () => {
        render(<Table selectable={false} />);
        press('j');
        expect(press(' ')).toBe(true);
        expect(press('x')).toBe(true);
    });

    it('drops the highlight when the list changes, and stays put in an empty one', () => {
        const { rerender } = render(<Table />);
        press('j');
        rerender(<Table rowCount={0} />);
        press('j');
        press('Enter');
        expect(row()).toBe('-1');
        expect(onOpenRow).not.toHaveBeenCalled();
    });
});
