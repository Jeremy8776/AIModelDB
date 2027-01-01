import { startTransition, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRowNavigation } from './useRowNavigation';

const onOpenRow = vi.fn();
const onToggleRow = vi.fn();
const rowsOf = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `r${i}` }));
const THREE = rowsOf(3);

function Table({ rows = THREE, dialog = false }: { rows?: { id: string }[]; dialog?: boolean }) {
    const { currentIndex } = useRowNavigation({ rows, scrollToRow: () => { }, rowElement: () => null, onOpenRow, onToggleRow });
    return <>
        <output>{currentIndex}</output>
        <button>sort</button>
        <input aria-label="search" />
        {dialog && <div role="dialog" aria-modal="true" />}
    </>;
}
const press = (key: string, target: Element = document.body, init = {}) => fireEvent.keyDown(target, { key, ...init });
const row = () => screen.getByRole('status').textContent;

/** Rows that take the focus, and say so to the hook, as EntityRow does. */
function Rows({ count }: { count: number }) {
    const body = useRef<HTMLDivElement>(null);
    const [, redraw] = useState(0);
    const { currentIndex, setCurrentRow } = useRowNavigation({
        rows: useMemo(() => rowsOf(count), [count]),
        // What the virtual list does: a scroll draws at once, before the new current row is rendered.
        scrollToRow: () => flushSync(() => redraw(n => n + 1)),
        rowElement: index => body.current?.children[index] as HTMLElement ?? null, onOpenRow, onToggleRow,
    });
    return <>
        <output>{currentIndex}</output>
        <div ref={body}>{rowsOf(count).map(({ id }, index) => <i key={id} tabIndex={-1} onFocus={() => setCurrentRow(index)} />)}</div>
    </>;
}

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
        expect(onOpenRow).toHaveBeenCalledWith(THREE[0]);
        expect(onOpenRow).toHaveBeenCalledTimes(1);
        expect(onToggleRow).toHaveBeenCalledTimes(2);
    });

    it('loses no key press when the table draws an older state in between', () => {
        render(<Rows count={30} />);
        // Not a React event, and not a browser event that React would render at once.
        const quick = (key: string) => startTransition(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key })); });
        act(() => { for (let i = 0; i < 20; i++) quick('ArrowDown'); });
        expect(row()).toBe('19');
        act(() => { quick('ArrowDown'); quick(' '); });
        expect(onToggleRow).toHaveBeenCalledWith({ id: 'r20' });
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

    it('goes on from the same row when more rows load under it', () => {
        const { rerender } = render(<Table />);
        press('j');
        press('j');
        rerender(<Table rows={rowsOf(6)} />);
        press('j');
        expect(row()).toBe('2');
    });

    it('has no current row in another list, and stays put in an empty one', () => {
        const { rerender } = render(<Table />);
        press('j');
        rerender(<Table rows={[{ id: 'other' }]} />);
        expect(row()).toBe('-1');
        rerender(<Table rows={[]} />);
        press('j');
        press('Enter');
        expect(row()).toBe('-1');
        expect(onOpenRow).not.toHaveBeenCalled();
    });
});
