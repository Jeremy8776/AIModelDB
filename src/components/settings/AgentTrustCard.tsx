/**
 * Settings > Agent Access > Trust: whether agent edits apply directly or wait
 * for review, and per connection whether an agent may write at all, and
 * whether the review view in its chat may approve queued changes.
 *
 * The main process owns these settings (electron/mcp/index.js) and enforces
 * read-only access itself, so this card only reads status and calls IPC.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';

type Api = NonNullable<NonNullable<Window['electronAPI']>['mcp']>;

interface Props {
    api: Api;
    status: McpServerStatus;
    busy: boolean;
    run: (action: () => Promise<McpServerStatus | null>) => void;
}

const CARD = 'rounded-xl border border-border bg-bg-card p-4 space-y-4';
const BUTTON = 'rounded-lg border border-border px-2 py-1 text-xs hover:border-accent disabled:opacity-50';

/** Has a token of its own, so it has a name and can be revoked. */
const own = (client: McpClientAccess) => client.oauth || client.agent === true;

export function AgentTrustCard({ api, status, busy, run }: Props) {
    const { t } = useTranslation();
    const modes: { value: McpServerStatus['writeMode']; label: string; hint: string }[] = [
        { value: 'direct', label: t('settings.agentAccess.trust.direct'), hint: t('settings.agentAccess.trust.directHint') },
        { value: 'review', label: t('settings.agentAccess.trust.review'), hint: t('settings.agentAccess.trust.reviewHint') },
    ];

    return (
        <div className={CARD}>
            <h4 className="font-medium flex items-center gap-2">
                <ShieldCheck size={16} className="text-text-secondary" />
                {t('settings.agentAccess.trust.title')}
            </h4>

            <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.trust.editsLegend')}</legend>
                {modes.map(mode => (
                    <label key={mode.value} className="flex items-start gap-2 cursor-pointer text-sm">
                        <input
                            type="radio"
                            name="mcpWriteMode"
                            value={mode.value}
                            checked={status.writeMode === mode.value}
                            disabled={busy}
                            onChange={() => run(() => api.setWriteMode(mode.value))}
                            className="mt-1 accent-accent"
                        />
                        <span>
                            <span className="font-medium">{mode.label}</span>
                            <span className="block text-xs text-text-secondary">{mode.hint}</span>
                        </span>
                    </label>
                ))}
            </fieldset>

            <div>
                <div className="text-xs font-medium text-text-secondary mb-2">{t('settings.agentAccess.trust.connections')}</div>
                <ul className="space-y-2">
                    {status.clients.map(client => (
                        <li key={client.id} className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="flex-1 min-w-[10rem]">
                                {own(client) ? client.name : t('settings.agentAccess.trust.staticToken')}
                                {!own(client) && <span className="block text-xs text-text-secondary">{t('settings.agentAccess.trust.staticTokenHint')}</span>}
                            </span>
                            <label className="sr-only" htmlFor={`mcp-access-${client.id}`}>
                                {t('settings.agentAccess.trust.accessFor', { name: own(client) ? client.name : t('settings.agentAccess.trust.staticToken') })}
                            </label>
                            <select
                                id={`mcp-access-${client.id}`}
                                value={client.access}
                                disabled={busy}
                                onChange={(e) => run(() => api.setClientAccess(client.id, e.target.value as McpClientAccess['access']))}
                                className="rounded-lg border border-border-input bg-bg-input px-2 py-1 text-xs"
                            >
                                <option value="read-write">{t('settings.agentAccess.trust.readWrite')}</option>
                                <option value="read-only">{t('settings.agentAccess.trust.readOnly')}</option>
                                <option value="approve-in-chat">{t('settings.agentAccess.trust.approveInChat')}</option>
                            </select>
                            {own(client) && (
                                <button type="button" className={BUTTON} disabled={busy} onClick={() => run(() => api.revokeClient(client.id))}>
                                    {t('settings.agentAccess.trust.revoke')}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
                <p className="text-xs text-text-secondary mt-2">{t('settings.agentAccess.trust.readOnlyHint')}</p>
                <p className="text-xs text-text-secondary mt-1">{t('settings.agentAccess.trust.approveInChatHint')}</p>
            </div>
        </div>
    );
}
