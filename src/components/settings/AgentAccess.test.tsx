/** Settings > Agent Access: port drafts, hidden tokens, IPC failures, output fields. */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./AgentReviewList', () => ({ AgentReviewList: () => null }));
vi.mock('./AgentTrustCard', () => ({ AgentTrustCard: () => null }));

import { AgentAccessSection } from './AgentAccessSection';
import { AgentBackgroundCard } from './AgentBackgroundCard';
import { AgentConnectCard } from './AgentConnectCard';
import { AgentOutputCard } from './AgentOutputCard';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789';
const status = (over: Partial<McpServerStatus> = {}): McpServerStatus => ({
    enabled: true, running: true, port: 47821, url: 'http://127.0.0.1:47821/mcp', token: TOKEN, tokenEncrypted: true,
    error: null, authorisedApps: [], writeMode: 'direct', output: { format: 'json', detail: 'compact', fields: [] },
    outputFields: ['provider', 'domain'], clients: [], ...over,
});

function mountSection(api: Record<string, unknown>) {
    (window as unknown as { electronAPI: unknown }).electronAPI = {
        mcp: { listAgents: vi.fn(async () => []), ...api },
    };
    return render(<AgentAccessSection />);
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('Agent Access section', () => {
    it('keeps a typed port when another action updates the status', async () => {
        mountSection({ getStatus: vi.fn(async () => status()), setEnabled: vi.fn(async () => status({ enabled: false })) });
        await flush();
        const port = screen.getByLabelText('settings.agentAccess.port') as HTMLInputElement;
        fireEvent.change(port, { target: { value: '50000' } });
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        await flush();
        expect(port.value).toBe('50000');
        expect(screen.getByText('settings.agentAccess.savePort')).toBeEnabled();
    });

    it('disables Save port for a value the main process would refuse', async () => {
        mountSection({ getStatus: vi.fn(async () => status()) });
        await flush();
        const port = screen.getByLabelText('settings.agentAccess.port');
        for (const value of ['', '80', '70000']) {
            fireEvent.change(port, { target: { value } });
            expect(screen.getByText('settings.agentAccess.savePort')).toBeDisabled();
        }
        expect(screen.getByText('settings.agentAccess.portInvalid')).toBeInTheDocument();
    });

    it('masks the token in the copy blocks while it is hidden', async () => {
        const { container } = mountSection({ getStatus: vi.fn(async () => status()) });
        await flush();
        expect(container.textContent).not.toContain(TOKEN);
        fireEvent.click(screen.getByLabelText('settings.agentAccess.showToken'));
        expect(container.textContent).toContain(TOKEN);
    });

    it('shows a failed load and a failed action instead of going blank', async () => {
        mountSection({ getStatus: vi.fn(async () => { throw new Error('IPC down'); }) });
        await flush();
        expect(screen.getByRole('alert').textContent).toBe('IPC down');

        mountSection({ getStatus: vi.fn(async () => status()), setEnabled: vi.fn(async () => { throw new Error('save failed'); }) });
        await flush();
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        await flush();
        expect(screen.getByText('save failed')).toBeInTheDocument();
    });

    it('warns when the token is locked or stored without encryption', async () => {
        mountSection({ getStatus: vi.fn(async () => status({ token: '', tokenLocked: true })) });
        await flush();
        expect(screen.getByText('settings.agentAccess.tokenLocked')).toBeInTheDocument();
    });
});

describe('Background card', () => {
    it('offers the start at sign-in only when background mode is on and the system allows it', async () => {
        const set = vi.fn(async (patch: object) => ({ keepRunning: true, startAtSignIn: false, canStartAtSignIn: true, ...patch }));
        (window as unknown as { electronAPI: unknown }).electronAPI = { background: { set, get: async () => ({ keepRunning: false, startAtSignIn: false, canStartAtSignIn: true }) } };
        render(<AgentBackgroundCard />);
        await flush();
        expect(screen.queryByText('settings.agentAccess.background.signIn')).toBeNull();
        fireEvent.click(screen.getByText('settings.agentAccess.background.keep'));
        await flush();
        expect(set).toHaveBeenCalledWith({ keepRunning: true });
        expect(screen.getByText('settings.agentAccess.background.signIn')).toBeInTheDocument();
    });
});

describe('Agent connect card', () => {
    it('offers Update to an agent that still uses the shared token', async () => {
        const agent = { id: 'cursor', name: 'Cursor', installed: true, status: 'shared', configPath: '/x', restartHint: '' };
        render(<AgentConnectCard api={{ listAgents: async () => [agent] } as never} refreshKey="k" authorisedApps={[]} onRevokeSso={() => {}} busy={false} />);
        await flush();
        expect(screen.getByText('settings.agentAccess.statusShared')).toBeInTheDocument();
        expect(screen.getByText('settings.agentAccess.update')).toBeInTheDocument();
    });

    it('shows a rejected connect call as an error under the agent', async () => {
        const agent = { id: 'cursor', name: 'Cursor', installed: true, status: 'none', configPath: '/x', restartHint: '' };
        const api = { listAgents: vi.fn(async () => [agent]), connectAgent: vi.fn(async () => { throw new Error('disk full'); }) };
        render(<AgentConnectCard api={api as never} refreshKey="k" authorisedApps={[]} onRevokeSso={() => {}} busy={false} />);
        await flush();
        fireEvent.click(screen.getByText('settings.agentAccess.connect'));
        await flush();
        expect(screen.getByText('disk full')).toBeInTheDocument();
    });

    it('shows a failed agent list with a retry', async () => {
        const listAgents = vi.fn().mockRejectedValueOnce(new Error('probe failed')).mockResolvedValueOnce([]);
        render(<AgentConnectCard api={{ listAgents } as never} refreshKey="k" authorisedApps={[]} onRevokeSso={() => {}} busy={false} />);
        await flush();
        expect(screen.getByRole('alert').textContent).toContain('probe failed');
        fireEvent.click(screen.getByText('common.retry'));
        await flush();
        expect(listAgents).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
    });
});

describe('Agent output card', () => {
    it('does not let the last ticked field be unticked, which would mean "all"', () => {
        const run = vi.fn();
        render(<AgentOutputCard api={{} as never} status={status({ output: { format: 'json', detail: 'compact', fields: ['provider'] } })} busy={false} run={run} />);
        const [provider, domain] = screen.getAllByRole('checkbox') as HTMLInputElement[];
        expect(provider).toBeDisabled();
        expect(domain).toBeEnabled();
    });
});
