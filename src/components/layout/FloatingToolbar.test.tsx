import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { model } from '../../services/mcp/agentFixtures.test-utils';
import { FloatingToolbar } from './FloatingToolbar';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));
vi.mock('../ModelComparison', () => ({ ModelComparison: ({ models }: { models: { id: string }[] }) => <div>comparing {models.map(m => m.id).join(',')}</div> }));

const models = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => model({ id }));
const show = (ids: string[]) => render(
    <FloatingToolbar selectedIds={new Set(ids)} models={models} theme="dark" onBulkDelete={() => { }} onBulkExport={() => { }} onSelectAll={() => { }} />
);

describe('FloatingToolbar compare', () => {
    it('compares up to six models, in the order they were picked', () => {
        show(['f', 'a', 'b', 'c', 'd', 'e']);
        fireEvent.click(screen.getByRole('button', { name: 'Compare (6)' }));
        expect(screen.getByText('comparing f,a,b,c,d,e')).toBeInTheDocument();
    });

    it.each([[['a']], [['a', 'b', 'c', 'd', 'e', 'f', 'g']]])('says why it cannot compare %s', ids => {
        show(ids);
        const button = screen.getByRole('button', { name: /^Compare/ });
        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).toHaveAttribute('title', 'Select 2 to 6 models to compare them');
        fireEvent.click(button);
        expect(screen.queryByText(/^comparing/)).toBeNull();
    });
});
