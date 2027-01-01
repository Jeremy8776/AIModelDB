import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { parseSearch, SEARCH_OPERATORS } from '../utils/searchQuery';

it('lists only keys that do something, with other ways to do the same marked "or"', () => {
    render(<KeyboardShortcutsModal isOpen onClose={() => { }} />);
    for (const dead of ['selAll', 'actExport', 'actDelete']) {
        expect(screen.queryByText(`shortcutsModal.${dead}`)).toBeNull();
    }
    const keys = (name: string) => within(screen.getByText(`shortcutsModal.${name}`).parentElement!);
    expect(keys('actRefresh').queryByText('Ctrl')).toBeNull();
    expect(keys('navNext').getByText('or')).toBeInTheDocument();
    expect(keys('actFocus').getByText('/')).toBeInTheDocument();
});

it('gives an example for every filter, and each one works', () => {
    const { container } = render(<KeyboardShortcutsModal isOpen onClose={() => { }} />);
    const examples = [...container.querySelectorAll('code')].map(code => code.textContent ?? '');
    for (const operator of SEARCH_OPERATORS) expect(examples.some(text => text.startsWith(`${operator}:`))).toBe(true);
    for (const text of examples) expect(parseSearch(text).issues).toEqual([]);
});
