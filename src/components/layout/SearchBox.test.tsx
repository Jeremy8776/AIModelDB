/** The keyboard and the mouse in the search suggestions. */
import { createRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SearchSuggestion } from '../../utils/searchSuggestions';
import { SearchBox } from './SearchBox';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

const LLAMA: SearchSuggestion = { kind: 'result', entity: 'models', id: 'm1', label: 'Llama 3' };
const LICENSE: SearchSuggestion = { kind: 'hint', operator: 'license', query: 'license: llama', cursor: 8 };

function mount(suggestions: SearchSuggestion[] = [LLAMA, LICENSE], issues = [] as Parameters<typeof SearchBox>[0]['issues']) {
    const onOpenResult = vi.fn();
    const suggest = vi.fn(() => suggestions);
    const inputRef = createRef<HTMLInputElement>();
    function Box() {
        const [query, setQuery] = useState('');
        return <SearchBox query={query} onQueryChange={setQuery} inputRef={inputRef} placeholder="Search" suggest={suggest} onOpenResult={onOpenResult} issues={issues} />;
    }
    render(<Box />);
    const input = screen.getByRole<HTMLInputElement>('combobox');
    const type = (value: string) => fireEvent.change(input, { target: { value } });
    const press = (key: string) => fireEvent.keyDown(input, { key });
    return { input, type, press, onOpenResult, suggest };
}

describe('SearchBox', () => {
    it('opens a record with the arrow keys and Enter, and keeps the text', () => {
        const { input, type, press, onOpenResult } = mount();
        type('llama');
        press('ArrowDown');
        expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
        expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id);
        press('Enter');
        expect(onOpenResult).toHaveBeenCalledWith('models', 'm1');
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(input.value).toBe('llama');
    });

    it('opens nothing on Enter when no row is highlighted', () => {
        const { type, press, onOpenResult } = mount();
        type('llama');
        press('Enter');
        expect(onOpenResult).not.toHaveBeenCalled();
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('opens the list again after Escape when the user types on', () => {
        const { type, press } = mount();
        type('l');
        press('Escape');
        expect(screen.queryByRole('listbox')).toBeNull();
        type('ll');
        expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('writes a filter, puts the cursor behind it and keeps the list open', () => {
        const { input, type } = mount();
        type('llama');
        fireEvent.click(screen.getAllByRole('option')[1]);
        expect(input.value).toBe('license: llama');
        expect(input.selectionStart).toBe(8);
        expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('asks for no suggestions while it is closed', () => {
        expect(mount().suggest).not.toHaveBeenCalled();
    });

    it('names an unknown filter and lists the ones that exist', () => {
        mount([], [{ kind: 'unknown', text: 'foo:bar', operator: 'foo' }]);
        expect(screen.getByRole('status')).toHaveTextContent(/"foo:" is not a filter\. Filters: provider: source:/);
    });
});
