import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useDialog } from '../hooks/useDialog';
import { ThemedSelect } from './ThemedSelect';

function Picker({ onChange = () => { } }: { onChange?: (v: string) => void }) {
    const [value, setValue] = useState('b');
    return <ThemedSelect ariaLabel="Letter" value={value} options={['a', 'b', 'c']} onChange={v => { setValue(v); onChange(v); }} />;
}
const button = () => screen.getByRole('combobox', { name: 'Letter' });
const active = () => document.getElementById(button().getAttribute('aria-activedescendant')!)?.textContent;

describe('ThemedSelect', () => {
    afterEach(() => vi.useRealTimers());

    it('stays open until the user is done', () => {
        vi.useFakeTimers();
        render(<Picker />);
        fireEvent.click(button());
        act(() => { vi.advanceTimersByTime(60_000); });
        expect(screen.getByRole('listbox')).toBeInTheDocument();
        fireEvent.mouseDown(document.body);
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('is a listbox that starts at the chosen option', () => {
        render(<Picker />);
        expect(button()).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(button());
        expect(button()).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('option', { selected: true })).toHaveTextContent('b');
        expect(active()).toBe('b');
    });

    it('works with the keyboard', () => {
        const onChange = vi.fn();
        render(<Picker onChange={onChange} />);
        button().focus();
        fireEvent.keyDown(button(), { key: 'ArrowDown' });
        fireEvent.keyDown(button(), { key: 'End' });
        expect(active()).toBe('c');
        fireEvent.keyDown(button(), { key: 'a' });
        expect(active()).toBe('a');
        fireEvent.keyDown(button(), { key: 'Enter' });
        expect(onChange).toHaveBeenCalledExactlyOnceWith('a');
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(document.activeElement).toBe(button());
    });

    it('Escape closes the menu first and the dialog around it second', () => {
        const onClose = vi.fn();
        function Dialog() {
            return <div {...useDialog('Export', onClose)}><Picker /></div>;
        }
        render(<Dialog />);
        fireEvent.click(button());
        fireEvent.keyDown(button(), { key: 'Escape' });
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.keyDown(button(), { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
