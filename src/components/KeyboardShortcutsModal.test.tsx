import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';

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
