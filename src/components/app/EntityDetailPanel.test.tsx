/** Deleting an MCP server or a skill from its panel, and Escape. */
import { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../../utils/confirmation';
import { EntityDetailPanel } from './EntityDetailPanel';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));

type Props = ComponentProps<typeof EntityDetailPanel>;

const server = { id: 'io.example/files', name: 'Files', source: 'registry', updatedAt: '2026-06-07' };
const skill = { id: 'skill-1', name: 'Writer', type: 'skill', origin: 'community', source: 'github', updated_at: '2026-06-07' };

let request: ConfirmationRequest | undefined;
const onQuestion = (e: Event) => { request = (e as CustomEvent).detail; };
afterEach(() => window.removeEventListener(SHOW_CONFIRMATION_EVENT, onQuestion));

function mountAndDelete(activeEntity: Props['activeEntity']) {
    const mounted = mount(activeEntity);
    fireEvent.click(screen.getByLabelText('common.delete'));
    return mounted;
}

function mount(activeEntity: Props['activeEntity']) {
    window.addEventListener(SHOW_CONFIRMATION_EVENT, onQuestion);
    const close = vi.fn();
    const deleteWithUndo = vi.fn();
    const list = { setOpenId: close, selection: { deleteWithUndo } };
    render(<EntityDetailPanel
        activeEntity={activeEntity}
        openModel={null}
        controller={{ uiState: {} } as unknown as Props['controller']}
        mcp={{} as Props['mcp']}
        skills={{} as Props['skills']}
        mcpList={{ ...list, openRecord: server } as unknown as Props['mcpList']}
        skillList={{ ...list, openRecord: skill } as unknown as Props['skillList']}
    />);
    return { close, deleteWithUndo };
}

describe('delete from the detail panel', () => {
    it.each([['mcp', server], ['skills', skill]] as const)('asks first, then deletes the open record of %s and closes', (entity, record) => {
        const { close, deleteWithUndo } = mountAndDelete(entity);
        expect(request?.type).toBe('danger');
        expect(deleteWithUndo).not.toHaveBeenCalled();

        request?.onConfirm();
        expect(deleteWithUndo).toHaveBeenCalledWith([record]);
        expect(close).toHaveBeenCalledWith(null);
    });
});

describe('Escape', () => {
    it.each(['mcp', 'skills'] as const)('closes the open %s panel', (entity) => {
        const { close } = mount(entity);
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(close).toHaveBeenCalledWith(null);
    });

    it('stays quiet in a field and behind a dialog', () => {
        const { close } = mount('mcp');
        const input = document.body.appendChild(document.createElement('input'));
        fireEvent.keyDown(input, { key: 'Escape' });
        input.remove();
        const dialog = document.body.appendChild(document.createElement('div'));
        dialog.setAttribute('aria-modal', 'true');
        fireEvent.keyDown(document.body, { key: 'Escape' });
        dialog.remove();
        expect(close).not.toHaveBeenCalled();
    });
});
