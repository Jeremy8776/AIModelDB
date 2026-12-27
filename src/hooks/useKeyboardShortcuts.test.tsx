import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

const refresh = vi.fn();
const help = vi.fn();
const settings = vi.fn();
const searchRef = createRef<HTMLInputElement>();

function App({ dialog = false }: { dialog?: boolean }) {
    useKeyboardShortcuts(searchRef, refresh, { onShowShortcuts: help, onOpenSettings: settings });
    return <>
        <input ref={searchRef} aria-label="search" />
        {dialog && <div role="dialog" aria-modal="true"><button>inside</button></div>}
    </>;
}
const press = (key: string, target: Element = document.body, init = {}) => fireEvent.keyDown(target, { key, ...init });

describe('useKeyboardShortcuts', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => (document.activeElement as HTMLElement)?.blur?.());

    it('work on the page', () => {
        render(<App />);
        press('?', document.body, { shiftKey: true });
        press('r');
        expect(help).toHaveBeenCalledTimes(1);
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('leave the keys to a field, so "?" and "r" can be typed', () => {
        render(<App />);
        const field = screen.getByLabelText('search');
        field.focus();
        expect(press('?', field)).toBe(true); // not prevented
        expect(press('r', field)).toBe(true);
        expect(help).not.toHaveBeenCalled();
        expect(refresh).not.toHaveBeenCalled();
    });

    it('do nothing behind an open dialog, and Escape leaves the focus in it', () => {
        render(<App dialog />);
        const button = screen.getByText('inside');
        button.focus();
        press('r', button);
        press('?', button);
        press(',', button, { ctrlKey: true });
        press('Escape', button);
        expect(refresh).not.toHaveBeenCalled();
        expect(help).not.toHaveBeenCalled();
        expect(settings).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(button);
    });

    it('a held r starts one sync, and Alt+R or Cmd+R none', () => {
        render(<App />);
        press('r');
        press('r', document.body, { repeat: true });
        press('r', document.body, { metaKey: true });
        press('r', document.body, { altKey: true });
        expect(refresh).toHaveBeenCalledTimes(1);
    });
});
