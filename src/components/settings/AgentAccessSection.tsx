/**
 * Settings > Agent Access: turns the local MCP server on and off and shows how
 * to connect an agent (Claude Code, Cursor and other MCP clients).
 *
 * The server itself lives in the Electron main process (electron/mcp). This
 * panel reads its status and calls window.electronAPI.mcp. Trust, output and
 * the review list are their own cards.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { claudeCodeCommand, maskToken, mcpServersJson } from '../../utils/mcpClientConfig';
import { AgentBackgroundCard } from './AgentBackgroundCard';
import { AgentConnectCard } from './AgentConnectCard';
import { AgentTrustCard } from './AgentTrustCard';
import { AgentOutputCard } from './AgentOutputCard';
import { AgentReviewList } from './AgentReviewList';

type Status = McpServerStatus;

/** Shows `display` (the token masked, say) and copies `text`. */
function CopyBlock({ label, text, display = text, copyLabel, copiedLabel }: { label: string; text: string; display?: string; copyLabel: string; copiedLabel: string }) {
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
            <pre className="text-xs rounded-lg border border-border bg-bg-input p-3 overflow-x-auto whitespace-pre-wrap break-all select-all">{display}</pre>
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
    const [actionError, setActionError] = useState<string | null>(null);
    // A port typed but not saved survives other actions' status updates.
    const portTouched = useRef(false);

    const apply = useCallback((next: Status | null) => {
        if (!next) return;
        setStatus(next);
        if (!portTouched.current) setPortDraft(String(next.port));
    }, []);

    useEffect(() => {
        if (!api) return;
        api.getStatus().then(apply).catch((error: unknown) => setActionError(error instanceof Error ? error.message : String(error)));
    }, [api, apply]);

    const run = async (action: () => Promise<Status | null>) => {
        setBusy(true);
        setActionError(null);
        try {
            apply(await action());
        } catch (error) {
            setActionError(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };
    const savePort = (port: number) => run(async () => {
        const next = await api!.setPort(port);
        if (next && next.port === port) portTouched.current = false;
        return next;
    });

    if (!api) {
        return <p className="text-sm text-text-secondary">{t('settings.agentAccess.desktopOnly')}</p>;
    }
    if (!status) return actionError ? <p className="text-sm text-red-500" role="alert">{actionError}</p> : null;

    const portValue = Number(portDraft);
    const portChanged = portDraft !== String(status.port);
    // The same rule as the main process, so Save never sends a port it will refuse.
    const portValid = portDraft.trim() !== '' && Number.isInteger(portValue) && portValue >= 1024 && portValue <= 65535;
    const token = status.token;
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
                        : status.paused ? t('settings.agentAccess.paused') : t('settings.agentAccess.stopped')}
                    {status.paused && (
                        <button type="button" disabled={busy} onClick={() => run(() => api.setEnabled(true))} className="text-accent hover:underline">
                            {t('tray.resume')}
                        </button>
                    )}
                </div>
                {status.error && <p className="text-sm text-red-500" role="alert">{status.error}</p>}
                {actionError && <p className="text-sm text-red-500" role="alert">{actionError}</p>}

                <div className="flex items-end gap-2">
                    <div>
                        <label htmlFor="mcpPort" className="block text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.port')}</label>
                        <input
                            id="mcpPort"
                            type="number"
                            min={1024}
                            max={65535}
                            value={portDraft}
                            onChange={(e) => { portTouched.current = true; setPortDraft(e.target.value); }}
                            aria-invalid={portChanged && !portValid}
                            aria-describedby={portChanged && !portValid ? 'mcpPortHint' : undefined}
                            className="w-28 rounded-lg border border-border-input bg-bg-input px-3 py-1.5 text-sm"
                        />
                    </div>
                    {portChanged && (
                        <button
                            type="button"
                            disabled={busy || !portValid}
                            onClick={() => savePort(portValue)}
                            className="rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent"
                        >
                            {t('settings.agentAccess.savePort')}
                        </button>
                    )}
                </div>
                {portChanged && !portValid && <p id="mcpPortHint" className="text-xs text-red-500">{t('settings.agentAccess.portInvalid')}</p>}

                <div>
                    <div className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.token')}</div>
                    <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs rounded-lg border border-border bg-bg-input px-3 py-1.5 break-all">
                            {showToken ? token : maskToken(token)}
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
                    {status.tokenLocked && <p className="text-xs text-red-500 mt-1" role="alert">{t('settings.agentAccess.tokenLocked')}</p>}
                    {!status.tokenLocked && status.tokenEncrypted === false && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{t('settings.agentAccess.tokenUnencrypted')}</p>
                    )}
                </div>
            </div>

            {status.enabled && <AgentBackgroundCard />}

            <AgentConnectCard
                api={api}
                refreshKey={`${status.url}|${status.token}|${status.clients.map(c => c.id).join()}`}
                onChanged={() => { api.getStatus().then(apply, () => { /* the card shows its own error */ }); }}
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
                    text={claudeCodeCommand(status.url, token)}
                    display={claudeCodeCommand(status.url, showToken ? token : maskToken(token))}
                    copyLabel={t('settings.agentAccess.copy')}
                    copiedLabel={t('settings.agentAccess.copied')}
                />
                <CopyBlock
                    label={t('settings.agentAccess.otherClients')}
                    text={mcpServersJson(status.url, token)}
                    display={mcpServersJson(status.url, showToken ? token : maskToken(token))}
                    copyLabel={t('settings.agentAccess.copy')}
                    copiedLabel={t('settings.agentAccess.copied')}
                />
                {!showToken && <p className="text-xs text-text-secondary">{t('settings.agentAccess.snippetHidden')}</p>}
                <p className="text-xs text-text-secondary">{t('settings.agentAccess.toolsHint')}</p>
            </div>
        </div>
    );
}
