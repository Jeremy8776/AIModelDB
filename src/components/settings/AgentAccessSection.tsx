/**
 * Settings > Agent Access: turns the local MCP server on and off and shows how
 * to connect an agent (Claude Code, Cursor and other MCP clients).
 *
 * The server itself lives in the Electron main process (electron/mcp). This
 * panel reads its status and calls window.electronAPI.mcp. Trust, output and
 * the review list are their own cards.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { claudeCodeCommand, maskToken, mcpServersJson } from '../../utils/mcpClientConfig';
import { AgentConnectCard } from './AgentConnectCard';
import { AgentTrustCard } from './AgentTrustCard';
import { AgentOutputCard } from './AgentOutputCard';
import { AgentReviewList } from './AgentReviewList';

type Status = McpServerStatus;

function CopyBlock({ label, text, copyLabel, copiedLabel }: { label: string; text: string; copyLabel: string; copiedLabel: string }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    };
    return (
        <div>
            <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-text-secondary">{label}</span>
                <button type="button" onClick={copy} className="flex items-center gap-1 text-xs text-accent hover:underline">
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    {copied ? copiedLabel : copyLabel}
                </button>
            </div>
            <pre className="text-xs rounded-lg border border-border bg-bg-input p-3 overflow-x-auto whitespace-pre-wrap break-all select-all">{text}</pre>
        </div>
    );
}

export function AgentAccessSection() {
    const { t } = useTranslation();
    const api = window.electronAPI?.mcp;
    const [status, setStatus] = useState<Status | null>(null);
    const [portDraft, setPortDraft] = useState('');
    const [showToken, setShowToken] = useState(false);
    const [busy, setBusy] = useState(false);

    const apply = useCallback((next: Status | null) => {
        if (!next) return;
        setStatus(next);
        setPortDraft(String(next.port));
    }, []);

    useEffect(() => {
        if (api) api.getStatus().then(apply);
    }, [api, apply]);

    const run = async (action: () => Promise<Status | null>) => {
        setBusy(true);
        try { apply(await action()); } finally { setBusy(false); }
    };

    if (!api) {
        return <p className="text-sm text-text-secondary">{t('settings.agentAccess.desktopOnly')}</p>;
    }
    if (!status) return null;

    const portValue = Number(portDraft);
    const portChanged = portDraft !== String(status.port);
    const bgCard = 'border-border bg-bg-card';

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    <Bot size={20} className="text-text-secondary" />
                    {t('settings.agentAccess.title')}
                </h3>
                <p className="text-sm text-text-secondary">{t('settings.agentAccess.description')}</p>
            </div>

            <div className={`rounded-xl border p-4 space-y-4 ${bgCard}`}>
                <label htmlFor="mcpEnabled" className="flex items-start gap-3 cursor-pointer group select-none">
                    <div className="relative mt-1">
                        <input
                            type="checkbox"
                            id="mcpEnabled"
                            checked={status.enabled}
                            disabled={busy}
                            onChange={(e) => run(() => api.setEnabled(e.target.checked))}
                            className="sr-only peer"
                        />
                        <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${status.enabled
                            ? 'bg-accent border-accent text-white'
                            : 'border-border-input group-hover:border-accent border-text-subtle'}`}>
                            {status.enabled && <Check size={14} strokeWidth={3} className="text-white" />}
                        </div>
                    </div>
                    <div className="flex-1">
                        <div className="font-medium text-sm">{t('settings.agentAccess.enable')}</div>
                        <p className="text-xs text-text-secondary mt-1">{t('settings.agentAccess.enableHint')}</p>
                    </div>
                </label>

                <div className="flex items-center gap-2 text-sm" role="status">
                    <span className={`w-2 h-2 rounded-full ${status.running ? 'bg-green-500' : 'bg-text-subtle'}`} aria-hidden="true" />
                    {status.running
                        ? t('settings.agentAccess.running', { url: status.url })
                        : t('settings.agentAccess.stopped')}
                </div>
                {status.error && <p className="text-sm text-red-500" role="alert">{status.error}</p>}

                <div className="flex items-end gap-2">
                    <div>
                        <label htmlFor="mcpPort" className="block text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.port')}</label>
                        <input
                            id="mcpPort"
                            type="number"
                            min={1024}
                            max={65535}
                            value={portDraft}
                            onChange={(e) => setPortDraft(e.target.value)}
                            className="w-28 rounded-lg border border-border-input bg-bg-input px-3 py-1.5 text-sm"
                        />
                    </div>
                    {portChanged && (
                        <button
                            type="button"
                            disabled={busy || !Number.isInteger(portValue)}
                            onClick={() => run(() => api.setPort(portValue))}
                            className="rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent"
                        >
                            {t('settings.agentAccess.savePort')}
                        </button>
                    )}
                </div>

                <div>
                    <div className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.token')}</div>
                    <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs rounded-lg border border-border bg-bg-input px-3 py-1.5 break-all">
                            {showToken ? status.token : maskToken(status.token)}
                        </code>
                        <button
                            type="button"
                            onClick={() => setShowToken(v => !v)}
                            aria-label={showToken ? t('settings.agentAccess.hideToken') : t('settings.agentAccess.showToken')}
                            className="p-1.5 rounded-lg border border-border hover:border-accent"
                        >
                            {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => run(() => api.regenerateToken())}
                            className="flex items-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs hover:border-accent"
                        >
                            <RefreshCw size={12} />
                            {t('settings.agentAccess.newToken')}
                        </button>
                    </div>
                    <p className="text-xs text-text-secondary mt-1">{t('settings.agentAccess.tokenHint')}</p>
                </div>
            </div>

            <AgentConnectCard
                api={api}
                refreshKey={`${status.url}|${status.token}`}
                authorisedApps={status.authorisedApps}
                onRevokeSso={() => run(() => api.revokeSso())}
                busy={busy}
            />

            <AgentReviewList />
            <AgentTrustCard api={api} status={status} busy={busy} run={run} />
            <AgentOutputCard api={api} status={status} busy={busy} run={run} />

            <div className={`rounded-xl border p-4 space-y-4 ${bgCard}`}>
                <h4 className="font-medium">{t('settings.agentAccess.connectTitle')}</h4>
                <CopyBlock
                    label={t('settings.agentAccess.claudeCode')}
                    text={claudeCodeCommand(status.url, status.token)}
                    copyLabel={t('settings.agentAccess.copy')}
                    copiedLabel={t('settings.agentAccess.copied')}
                />
                <CopyBlock
                    label={t('settings.agentAccess.otherClients')}
                    text={mcpServersJson(status.url, status.token)}
                    copyLabel={t('settings.agentAccess.copy')}
                    copiedLabel={t('settings.agentAccess.copied')}
                />
                <p className="text-xs text-text-secondary">{t('settings.agentAccess.toolsHint')}</p>
            </div>
        </div>
    );
}
