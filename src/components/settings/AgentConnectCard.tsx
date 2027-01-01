/**
 * Settings > Agent Access: detected MCP clients with one-click Connect, and
 * the apps connected by sign-in (OAuth) with a Revoke button.
 *
 * File writes happen in the main process (electron/mcp/harnesses.js); this
 * card only lists the result and calls connect / disconnect.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plug, Unplug, RefreshCw } from 'lucide-react';

type Api = NonNullable<NonNullable<Window['electronAPI']>['mcp']>;

interface Props {
    api: Api;
    /** Changes when the URL or token changes, so statuses are re-read. */
    refreshKey: string;
    /** An agent was connected or disconnected, so the list of connections changed. */
    onChanged?: () => void;
    authorisedApps: string[];
    onRevokeSso: () => void;
    busy: boolean;
}

const BUTTON = 'flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs hover:border-accent disabled:opacity-50';

export function AgentConnectCard({ api, refreshKey, onChanged, authorisedApps, onRevokeSso, busy }: Props) {
    const { t } = useTranslation();
    const [agents, setAgents] = useState<McpAgent[] | null>(null);
    const [working, setWorking] = useState<string | null>(null);
    const [message, setMessage] = useState<{ id: string; text: string; error: boolean } | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        setLoadError(null);
        api.listAgents()
            .then(list => { if (active && list) setAgents(list); })
            .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : String(error)); });
        return () => { active = false; };
    }, [api, refreshKey, attempt]);

    const change = async (agent: McpAgent, connect: boolean) => {
        setWorking(agent.id);
        setMessage(null);
        try {
            const result = connect ? await api.connectAgent(agent.id) : await api.disconnectAgent(agent.id);
            if (!result) return;
            setAgents(result.agents);
            onChanged?.();
            setMessage(result.ok
                ? { id: agent.id, text: connect ? `${t('settings.agentAccess.agentConnected')} ${t(`settings.agentAccess.restartHints.${agent.id}`, { defaultValue: agent.restartHint })}` : t('settings.agentAccess.agentDisconnected'), error: false }
                : { id: agent.id, text: result.error || '', error: true });
        } catch (error) {
            setMessage({ id: agent.id, text: error instanceof Error ? error.message : String(error), error: true });
        } finally {
            setWorking(null);
        }
    };

    const sorted = (agents || []).slice().sort((a, b) => Number(b.installed) - Number(a.installed));

    return (
        <div className="rounded-xl border border-border bg-bg-card p-4 space-y-4">
            <div>
                <h4 className="font-medium">{t('settings.agentAccess.agentsTitle')}</h4>
                <p className="text-xs text-text-secondary mt-1">{t('settings.agentAccess.agentsHint')}</p>
            </div>

            {loadError && (
                <p className="text-sm text-red-500" role="alert">
                    {loadError}{' '}
                    <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>{t('common.retry')}</button>
                </p>
            )}

            <ul className="divide-y divide-border">
                {sorted.map(agent => {
                    const connected = agent.status === 'current' || agent.status === 'shared' || agent.status === 'stale';
                    const statusText = agent.status === 'current' ? t('settings.agentAccess.statusConnected')
                        : agent.status === 'shared' ? t('settings.agentAccess.statusShared')
                        : agent.status === 'stale' ? t('settings.agentAccess.statusStale')
                        : agent.status === 'unreadable' ? t('settings.agentAccess.statusUnreadable')
                        : agent.status === 'launcher' ? t('settings.agentAccess.statusLauncher')
                        : agent.installed ? t('settings.agentAccess.statusDetected') : t('settings.agentAccess.statusNotFound');
                    return (
                        <li key={agent.id} className="py-2">
                            <div className="flex items-center gap-3">
                                <div className="flex-1 min-w-0">
                                    <div className={`text-sm font-medium ${agent.installed ? '' : 'text-text-subtle'}`}>{agent.name}</div>
                                    <div className={`text-xs text-text-secondary ${agent.status === 'launcher' ? '' : 'truncate'}`} title={agent.configPath}>{statusText}</div>
                                </div>
                                {agent.status !== 'current' && agent.status !== 'unreadable' && agent.status !== 'launcher' && (agent.installed || connected) && (
                                    <button type="button" className={BUTTON} disabled={busy || working !== null} onClick={() => change(agent, true)}>
                                        {connected ? <RefreshCw size={12} /> : <Plug size={12} />}
                                        {connected ? t('settings.agentAccess.update') : t('settings.agentAccess.connect')}
                                    </button>
                                )}
                                {connected && (
                                    <button type="button" className={BUTTON} disabled={busy || working !== null} onClick={() => change(agent, false)}>
                                        <Unplug size={12} />
                                        {t('settings.agentAccess.disconnect')}
                                    </button>
                                )}
                            </div>
                            {message && message.id === agent.id && (
                                <p className={`text-xs mt-1 ${message.error ? 'text-red-500' : 'text-text-secondary'}`} role={message.error ? 'alert' : 'status'}>
                                    {message.text}
                                </p>
                            )}
                        </li>
                    );
                })}
            </ul>

            <div className="border-t border-border pt-3">
                <div className="text-sm font-medium">{t('settings.agentAccess.ssoTitle')}</div>
                <p className="text-xs text-text-secondary mt-1">{t('settings.agentAccess.ssoHint')}</p>
                <div className="flex items-center gap-2 mt-2">
                    <span className="flex-1 text-xs">
                        {authorisedApps.length > 0 ? authorisedApps.join(', ') : t('settings.agentAccess.ssoNone')}
                    </span>
                    {authorisedApps.length > 0 && (
                        <button type="button" className={BUTTON} disabled={busy} onClick={onRevokeSso}>
                            {t('settings.agentAccess.revokeAll')}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
