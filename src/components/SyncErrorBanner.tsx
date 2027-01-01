import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { MCP_SOURCES, SKILL_SOURCES } from '../services/sources/entitySources';
import { blockedSourceIn, splitSyncErrors } from '../services/sync/sourceError';
import type { SourceError } from '../services/syncService';
import { ProblemActions } from './ProblemActions';

/**
 * Sync error banner shared by the Models, MCP and Skills tabs.
 *
 * A Models sync reports a list of `{ source, message }`. The MCP and Skills
 * hooks record one string per failed source ("glama: Request failed: 401",
 * joined with " · " or " | "). Raw HTTP codes are not useful to read, so each
 * entry is turned into a sentence that says what happened and what to do, and
 * the banner can be dismissed or retried.
 */

const SOURCE_LABELS = new Map<string, string>(
    [...MCP_SOURCES, ...SKILL_SOURCES].map(source => [source.key, source.label] as const)
);

/** One recorded error to one readable sentence. Exported for tests. */
export function describeSyncError(t: TFunction, entry: string): string {
    const match = entry.match(/^([a-z0-9-]+):\s*(.*)$/i);
    const key = match?.[1];
    const detail = match ? match[2] : entry;
    const label = (key && SOURCE_LABELS.get(key)) || key;
    return describe(t, label, detail, 'dataSources');
}

/** One failed source of a Models sync to one readable sentence. Exported for tests. */
export function describeSourceError(t: TFunction, { source, message }: SourceError): string {
    // A full sentence was already written for people (see services/api/utils/source-http.ts).
    if (/[.?!]$/.test(message)) return `${source}: ${message}`;
    // Model providers keep their key under API Config, the other sources under Data Sources.
    return describe(t, source, message);
}

function describe(t: TFunction, label: string | undefined, detail: string, tab?: 'dataSources'): string {
    const prefix = label ? `${label}: ` : '';
    const place = [
        t('settings.title', { defaultValue: 'Settings' }),
        tab && t('settings.tabs.dataSources', { defaultValue: 'Data Sources' }),
    ].filter(Boolean).join(' > ');

    // Already written for people (e.g. the Glama key message, or a source that got part of its list).
    if (/Settings > |^\d+ of \d+ requests failed/.test(detail)) return `${prefix}${detail}`;
    if (/\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(detail)) {
        return prefix + t('syncErrors.denied', { defaultValue: 'access was denied. Check the API key or token in {{place}}.', place });
    }
    if (/\b429\b|rate.?limit|too many requests/i.test(detail)) {
        return prefix + t('syncErrors.rateLimited', { defaultValue: 'rate limited. Wait a few minutes, or add a token in {{place}} for a higher limit.', place });
    }
    const status = detail.match(/\b5\d\d\b/)?.[0];
    if (status) {
        return prefix + t('syncErrors.unavailable', { defaultValue: 'the service is having problems right now ({{status}}). Try again later.', status });
    }
    if (/timed? ?out/i.test(detail)) {
        return prefix + t('syncErrors.timedOut', { defaultValue: 'did not answer in time. Try again later.' });
    }
    if (/failed to fetch|fetch failed|network|econn|enotfound|abort/i.test(detail)) {
        return prefix + t('syncErrors.noConnection', { defaultValue: 'could not connect. Check your internet connection.' });
    }
    return `${prefix}${detail}`;
}

interface SyncErrorBannerProps {
    /** One string per sync, from the MCP and Skills hooks. */
    message?: string;
    /** One entry per source, from a Models sync. */
    errors?: SourceError[];
    theme: 'light' | 'dark';
    onRetry?: () => void;
    isSyncing?: boolean;
    /** Turns off a source that refuses this region. Gets its settings key. */
    onTurnOff?: (sourceId: string) => void;
}

export function SyncErrorBanner({ message: text = '', errors = [], theme, onRetry, isSyncing, onTurnOff }: SyncErrorBannerProps) {
    const { t } = useTranslation();
    const entries: { text: string; source?: string; blockedSourceId?: string }[] = [
        ...splitSyncErrors(text).map(entry => {
            const blockedSourceId = blockedSourceIn(entry);
            return { text: describeSyncError(t, entry), blockedSourceId, source: blockedSourceId && (SOURCE_LABELS.get(blockedSourceId) ?? blockedSourceId) };
        }),
        ...errors.map(error => ({ ...error, text: describeSourceError(t, error) })),
    ];
    const message = entries.map(entry => entry.text).join('\n');
    const [dismissedMessage, setDismissedMessage] = useState<string | null>(null);

    // A new failure should show even if the previous one was dismissed.
    useEffect(() => {
        if (dismissedMessage !== null && dismissedMessage !== message) setDismissedMessage(null);
    }, [message, dismissedMessage]);

    if (entries.length === 0 || dismissedMessage === message) return null;

    const textColour = theme === 'dark' ? 'text-red-300' : 'text-red-700';

    return (
        <div role="alert" className={`flex items-start gap-3 p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-sm ${textColour}`}>
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0 space-y-0.5">
                {entries.map((entry, index) => (
                    <div key={index}>
                        {entry.text}
                        {onTurnOff && entry.blockedSourceId && (
                            <button
                                type="button"
                                onClick={() => onTurnOff(entry.blockedSourceId!)}
                                disabled={isSyncing}
                                className="ms-2 font-medium underline underline-offset-2 hover:no-underline disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {t('syncErrors.turnOff', { defaultValue: 'Turn off {{source}}', source: entry.source })}
                            </button>
                        )}
                    </div>
                ))}
                <ProblemActions className="pt-1" details={[...splitSyncErrors(text), ...errors.map(error => `${error.source}: ${error.message}`)].join('\n')} />
            </div>
            {onRetry && (
                <button
                    type="button"
                    onClick={onRetry}
                    disabled={isSyncing}
                    className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium border border-red-500/40 hover:bg-red-500/15 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <RefreshCw size={12} className={isSyncing ? 'animate-spin' : ''} />
                    {t('common.retry', { defaultValue: 'Retry' })}
                </button>
            )}
            <button
                type="button"
                onClick={() => setDismissedMessage(message)}
                aria-label={t('common.dismiss', { defaultValue: 'Dismiss' })}
                className="shrink-0 rounded p-0.5 hover:bg-red-500/15"
            >
                <X size={14} />
            </button>
        </div>
    );
}
