/**
 * Agent review rows: agent edits waiting for approval (when "Queue for my
 * review" is on) and records an agent flagged.
 *
 * AgentReviewItems is the one list of rows; the review pop-up
 * (../AgentReviewModal.tsx) shows it. AgentReviewList is the summary card in
 * Settings > Agent Access, with a button that opens the pop-up.
 *
 * Each row shows who proposed it, the evidence link and the before and after
 * values. Approve re-runs the agent's tool on the current data; a flag can be
 * answered Keep (clear the flag) or Remove (delete the record).
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck } from 'lucide-react';
import { approveChange, loadReviewStore, rejectChange, resolveFlag, useReviewState } from '../../services/mcp/agentReviewStore';
import { useModal } from '../../context/ModalContext';
import type { PendingChange } from '../../services/mcp/agentReview';
import { safeHref } from '../../utils/external-links';

const CARD = 'rounded-xl border border-border bg-bg-card p-4 space-y-3';
const BUTTON = 'rounded-lg border border-border px-2 py-1 text-xs hover:border-accent disabled:opacity-50';
const PRIMARY = 'rounded-lg bg-accent text-white px-2 py-1 text-xs hover:opacity-90 disabled:opacity-50';

function ChangeRow({ change }: { change: PendingChange }) {
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const act = async (action: () => Promise<void> | void) => {
        setBusy(true);
        setError(null);
        try { await action(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
    };
    const who = change.client || t('settings.agentAccess.review.anAgent');
    const kind = t(`settings.agentAccess.review.kind.${change.kind}`);

    return (
        <li className="rounded-lg border border-border p-3 text-sm space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{change.recordName}</span>
                <span className="text-xs text-text-secondary">
                    {kind} · {change.type === 'flag'
                        ? t('settings.agentAccess.review.flaggedBy', { who })
                        : change.isNew ? t('settings.agentAccess.review.addedBy', { who }) : t('settings.agentAccess.review.editedBy', { who })}
                    {' · '}{new Date(change.createdAt).toLocaleString()}
                </span>
            </div>
            {change.reason && <p>{change.reason}</p>}
            {change.changes.length > 0 && (
                <table className="w-full text-xs">
                    <thead>
                        {/* text-start goes on each th: the browser centres them even when the row says start. */}
                        <tr className="text-text-secondary">
                            <th scope="col" className="font-medium text-start pe-2">{t('settings.agentAccess.review.field')}</th>
                            <th scope="col" className="font-medium text-start pe-2">{t('settings.agentAccess.review.before')}</th>
                            <th scope="col" className="font-medium text-start">{t('settings.agentAccess.review.after')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {change.changes.map(c => (
                            <tr key={c.field} className="align-top">
                                <td className="pe-2"><code>{c.field}</code></td>
                                <td className="pe-2 text-text-secondary break-words">{c.before}</td>
                                <td className="break-words">{c.after}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {change.evidence_url && (
                <a href={safeHref(change.evidence_url)} target="_blank" rel="noopener noreferrer" className="block text-xs text-accent hover:underline break-all">
                    {t('settings.agentAccess.review.evidence')}: {change.evidence_url}
                </a>
            )}
            <div className="flex gap-2">
                {change.type === 'flag' ? (
                    <>
                        <button type="button" className={PRIMARY} disabled={busy} onClick={() => act(() => resolveFlag(change.id, true))}>{t('settings.agentAccess.review.keep')}</button>
                        <button type="button" className={BUTTON} disabled={busy} onClick={() => act(() => resolveFlag(change.id, false))}>{t('settings.agentAccess.review.remove')}</button>
                    </>
                ) : (
                    <>
                        <button type="button" className={PRIMARY} disabled={busy} onClick={() => act(() => approveChange(change.id))}>{t('common.approve')}</button>
                        <button type="button" className={BUTTON} disabled={busy} onClick={() => act(() => rejectChange(change.id))}>{t('settings.agentAccess.review.reject')}</button>
                    </>
                )}
            </div>
            {error && <p className="text-xs text-red-500" role="alert">{error}</p>}
        </li>
    );
}

/** The pending rows, or the empty message. */
export function AgentReviewItems() {
    const { t } = useTranslation();
    const { pending } = useReviewState();
    useEffect(() => { void loadReviewStore(); }, []);
    return pending.length === 0
        ? <p className="text-sm text-text-secondary">{t('settings.agentAccess.review.empty')}</p>
        : <ul className="space-y-2">{pending.map(change => <ChangeRow key={change.id} change={change} />)}</ul>;
}

/** Settings > Agent Access: counts and a button to open the review pop-up. */
export function AgentReviewList() {
    const { t } = useTranslation();
    const { pending, validations } = useReviewState();
    const { setShowAgentReview } = useModal();
    useEffect(() => { void loadReviewStore(); }, []);

    return (
        <div className={CARD}>
            <h4 className="font-medium flex items-center gap-2">
                <ClipboardCheck size={16} className="text-text-secondary" />
                {t('settings.agentAccess.review.title', { count: pending.length })}
            </h4>
            <p className="text-xs text-text-secondary">{t('settings.agentAccess.review.validated', { count: validations.size })}</p>
            {pending.length === 0
                ? <p className="text-sm text-text-secondary">{t('settings.agentAccess.review.empty')}</p>
                : <button type="button" className={PRIMARY} onClick={() => setShowAgentReview(true)}>{t('settings.agentAccess.review.open')}</button>}
        </div>
    );
}
