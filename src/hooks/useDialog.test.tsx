import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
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