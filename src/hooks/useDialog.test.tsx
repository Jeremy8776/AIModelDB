import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { nextTrappedFocus, useDialog } from './useDialog';

function Harness({ label }: { label?: string }) {
    const [open, setOpen] = useState(false);
    const dialogProps = useDialog(label);
    return (
        <>
            <button onClick={() => setOpen(true)}>open</button>
            {open && (
                <div {...dialogProps} data-testid="dialog">
                    {!label && <h2>Export models</h2>}
                    <button onClick={() => setOpen(false)}>first</button>
                    <button>last</button>
                </div>
            )}
        </>
    );
}

describe('useDialog', () => {
    it('marks the dialog, names it from its heading and moves focus inside', () => {
        render(<Harness />);
        const opener = screen.getByText('open');
        opener.focus();
        fireEvent.click(opener);

        const dialog = screen.getByTestId('dialog');
        expect(dialog.getAttribute('role')).toBe('dialog');
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Export models');
        expect(document.activeElement).toBe(screen.getByText('first'));
    });

    it('uses the label when there is no heading', () => {
        render(<Harness label="Delete model" />);
        fireEvent.click(screen.getByText('open'));
        expect(screen.getByTestId('dialog').getAttribute('aria-label')).toBe('Delete model');
    });

    it('keeps Tab inside and returns focus on close', () => {
        render(<Harness />);
        const opener = screen.getByText('open');
        opener.focus();
        fireEvent.click(opener);
        const first = screen.getByText('first');
        const last = screen.getByText('last');

        last.focus();
        fireEvent.keyDown(last, { key: 'Tab' });
        expect(document.activeElement).toBe(first);
        fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(last);

        act(() => { fireEvent.click(first); });
        expect(document.activeElement).toBe(opener);
    });

    it('leaves the browser order alone in the middle of the dialog', () => {
        const root = document.createElement('div');
        root.innerHTML = '<button>a</button><button>b</button><button>c</button>';
        const [a, b] = Array.from(root.querySelectorAll('button'));
        expect(nextTrappedFocus(root, b, false)).toBeNull();
        expect(nextTrappedFocus(root, null, false)).toBe(a);
    });
});

function Dialog({ onClose, children }: { onClose?: () => void; children?: React.ReactNode }) {
    return <div {...useDialog('Test', onClose)}><button>inside</button>{children}</div>;
}

describe('Escape in useDialog', () => {
    const escape = (target: Element = document.body, init = {}) => fireEvent.keyDown(target, { key: 'Escape', ...init });

    it('closes the dialog, also when the focus is not in it', () => {
        const onClose = vi.fn();
        render(<Dialog onClose={onClose} />);
        escape(screen.getByText('inside'));
        (document.activeElement as HTMLElement).blur();
        escape();
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('closes only the topmost of two dialogs', () => {
        const under = vi.fn();
        const over = vi.fn();
        const { rerender } = render(<><Dialog onClose={under} /></>);
        rerender(<><Dialog onClose={under} /><Dialog onClose={over} /></>);
        escape();
        expect(over).toHaveBeenCalledTimes(1);
        expect(under).not.toHaveBeenCalled();
    });

    it('closes only the inner one when a dialog opens together with the one around it', () => {
        const outer = vi.fn();
        const inner = vi.fn();
        render(<Dialog onClose={outer}><Dialog onClose={inner} /></Dialog>);
        escape();
        expect(inner).toHaveBeenCalledTimes(1);
        expect(outer).not.toHaveBeenCalled();
    });

    it('leaves the dialog below alone when the topmost has no way to close', () => {
        const under = vi.fn();
        const { rerender } = render(<><Dialog onClose={under} /></>);
        rerender(<><Dialog onClose={under} /><Dialog /></>);
        escape();
        expect(under).not.toHaveBeenCalled();
    });

    it('stays open when something inside used the key, and when the key is held', () => {
        const onClose = vi.fn();
        render(<Dialog onClose={onClose}><input aria-label="menu" onKeyDown={e => e.preventDefault()} /></Dialog>);
        escape(screen.getByLabelText('menu'));
        escape(document.body, { repeat: true });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('uses the newest handler', () => {
        const first = vi.fn();
        const second = vi.fn();
        const { rerender } = render(<Dialog onClose={first} />);
        rerender(<Dialog onClose={second} />);
        escape();
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);
    });
});
