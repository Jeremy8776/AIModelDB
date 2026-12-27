/** Deleting an MCP server or a skill from its panel, the undo, and Escape. */
import { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { UndoToastData } from '../toasts/UndoToast';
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
    let undo: UndoToastData | undefined;
    const mcp = { deleteServer: vi.fn(), restoreServer: vi.fn() };
    const skills = { deleteSkill: vi.fn(), restoreSkill: vi.fn() };
    const close = vi.fn();
    render(<EntityDetailPanel
        activeEntity={activeEntity}
        openModel={null}
        controller={{ uiState: {}, models: [], modalState: { setUndoToast: (toast: UndoToastData) => { undo = toast; } } } as unknown as Props['controller']}
        mcp={mcp as unknown as Props['mcp']}
        skills={skills as unknown as Props['skills']}
        mcpList={{ currentMcpSelected: server, setMcpSelected: close } as unknown as Props['mcpList']}
        skillList={{ currentSkillSelected: skill, setSkillSelected: close } as unknown as Props['skillList']}
    />);
    return { mcp, skills, close, undo: () => undo };
}

describe('delete from the detail panel', () => {
    it('asks first, then deletes the MCP server and can put it back', () => {
        const { mcp, close, undo } = mountAndDelete('mcp');
        expect(request?.type).toBe('danger');
        expect(mcp.deleteServer).not.toHaveBeenCalled();

        request?.onConfirm();
        expect(mcp.deleteServer).toHaveBeenCalledWith(server.id);
        expect(close).toHaveBeenCalledWith(null);
        expect(undo()?.message).toBe('Deleted "Files"');
        undo()?.onUndo();
        expect(mcp.restoreServer).toHaveBeenCalledWith(server);
    });

    it('does the same for a skill', () => {
        const { skills, undo } = mountAndDelete('skills');
        request?.onConfirm();
        expect(skills.deleteSkill).toHaveBeenCalledWith(skill.id);
        undo()?.onUndo();
        expect(skills.restoreSkill).toHaveBeenCalledWith(skill);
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
