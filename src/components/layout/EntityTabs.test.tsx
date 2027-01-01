import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EntityTypeProvider, useEntityType } from '../../context/EntityTypeContext';
import { EntityPanel, EntityTabs } from './EntityTabs';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

function Page() {
    const { activeEntity } = useEntityType();
    return <><EntityTabs /><EntityPanel entity={activeEntity}>content of {activeEntity}</EntityPanel></>;
}
const show = () => render(<EntityTypeProvider><Page /></EntityTypeProvider>);
const tab = (name: string) => screen.getByRole('tab', { name });
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

describe('EntityTabs', () => {
    afterEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('dir');
    });

    it('names the panel of the open tab, and points to no panel that is not there', () => {
        show();
        expect(screen.getByRole('tabpanel', { name: 'Models' })).toHaveTextContent('content of models');
        for (const item of screen.getAllByRole('tab')) {
            const target = item.getAttribute('aria-controls');
            expect(target === null || document.getElementById(target) !== null).toBe(true);
        }
    });

    it('is one Tab stop, and the arrows open the next tab, round the ends too', () => {
        show();
        expect(screen.getAllByRole('tab').map(item => item.tabIndex)).toEqual([0, -1, -1]);
        tab('Models').focus();
        press('ArrowRight');
        expect(tab('MCP Servers')).toHaveFocus();
        expect(screen.getByRole('tabpanel', { name: 'MCP Servers' })).toBeInTheDocument();
        press('End');
        press('ArrowRight');
        expect(tab('Models')).toHaveFocus();
        press('ArrowLeft');
        expect(tab('Skills')).toHaveAttribute('aria-selected', 'true');
    });

    it('turns the arrows round in a right-to-left language', () => {
        document.documentElement.dir = 'rtl';
        show();
        tab('Models').focus();
        press('ArrowLeft');
        expect(tab('MCP Servers')).toHaveFocus();
    });
});
