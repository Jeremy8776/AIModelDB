import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import { FloatingToolbar } from './FloatingToolbar';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));
vi.mock('../ModelComparison', () => ({ ModelComparison: ({ models }: { models: { id: string }[] }) => <div>comparing {models.map(m => m.id).join(',')}</div> }));

const actions = { theme: 'dark' as const, onDelete: () => { }, onExport: () => { }, onClear: () => { } };
const bar = (ids: string[]) => <FloatingToolbar {...actions} count={ids.length} compare={ids.map(id => model({ id }))} />;

describe('FloatingToolbar', () => {
    it('compares up to six models, in the order they were picked', () => {
        render(bar(['f', 'a', 'b', 'c', 'd', 'e']));
        fireEvent.click(screen.getByRole('button', { name: 'Compare (6)' }));
        expect(screen.getByText('comparing f,a,b,c,d,e')).toBeInTheDocument();
    });

    it.each([[['a']], [['a', 'b', 'c', 'd', 'e', 'f', 'g']]])('says why it cannot compare %s', ids => {
        render(bar(ids));
        const button = screen.getByRole('button', { name: /^Compare/ });
        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).toHaveAttribute('title', 'Select 2 to 6 models to compare them');
        fireEvent.click(button);
        expect(screen.queryByText(/^comparing/)).toBeNull();
    });

    it('leaves no button for the Tab key without a selection, and forgets an open comparison', () => {
        const { rerender } = render(bar(['a', 'b']));
        fireEvent.click(screen.getByRole('button', { name: 'Compare (2)' }));
        rerender(bar([]));
        expect(screen.queryAllByRole('button')).toEqual([]);
        rerender(bar(['a', 'b']));
        expect(screen.queryByText(/^comparing/)).toBeNull();
    });

    it('offers no comparison for servers and skills', () => {
        render(<FloatingToolbar {...actions} count={2} />);
        expect(screen.getAllByRole('button').map(button => button.title)).toEqual(['Export selected', 'Delete selected', 'Clear selection']);
    });
});
