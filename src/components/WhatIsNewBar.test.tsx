import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WhatIsNew } from '../hooks/useWhatIsNew';
import { WhatIsNewBar } from './WhatIsNewBar';

vi.mock('react-i18next', () => import('../test/fakeTranslation'));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { currency: 'USD' } }) }));

const price = (input: number) => ({ unit: '1M tokens', input, output: 10, currency: 'USD' });
const view = (since: WhatIsNew['since']) => ({
    since, setSince: vi.fn(), showCopies: false, setShowCopies: vi.fn(), keep: vi.fn(),
    history: {
        lastSync: '2027-01-01T10:00:00Z', dates: {},
        changes: [{ id: 'a', name: 'Widget', at: '2027-01-01T10:00:00Z', price: { from: price(2), to: price(3) } }],
    },
}) as unknown as WhatIsNew;

describe('WhatIsNewBar', () => {
    it('is not there while the view is closed', () => {
        const { container } = render(<WhatIsNewBar view={view(null)} entity="models" copies={0} onOpenModel={() => { }} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('opens the favourite whose price changed, and closes the view', () => {
        const open = vi.fn();
        const state = view('sync');
        render(<WhatIsNewBar view={state} entity="models" copies={12} onOpenModel={open} />);
        expect(screen.getByText(/price was .*2.*now .*3/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Widget' }));
        expect(open).toHaveBeenCalledWith('a');
        fireEvent.click(screen.getByRole('button', { name: /Show 12 repackaged/ }));
        expect(state.setShowCopies).toHaveBeenCalledWith(true);
        fireEvent.click(screen.getByRole('button', { name: 'Show everything' }));
        expect(state.setSince).toHaveBeenCalledWith(null);
    });
});
