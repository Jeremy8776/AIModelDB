/**
 * Agent review pop-up: agent edits waiting for approval and records an agent
 * flagged, over whatever the user is doing.
 *
 * It opens by itself when a new change arrives (useAgentReviewPopup in
 * ModalManager) and from Settings > Agent Access. The rows are the shared
 * AgentReviewItems, so this and Settings never drift apart.
 *
 * z-[60] keeps it above the Settings modal (z-50) when opened from there.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck, X } from 'lucide-react';
import { useDialog } from '../hooks/useDialog';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useReviewState } from '../services/mcp/agentReviewStore';
import { AgentReviewItems } from './settings/AgentReviewList';

interface AgentReviewModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function AgentReviewModal({ isOpen, onClose }: AgentReviewModalProps) {
    const { t } = useTranslation();
    const dialogProps = useDialog();
    const { pending } = useReviewState();
    useBodyScrollLock(isOpen);

    if (!isOpen) return null;

    return (
        <div {...dialogProps} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
            <div
                className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-border bg-bg text-text shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
            >
                <div className="flex items-center justify-between gap-3 p-5 border-b border-border">
                    <div className="flex items-center gap-3">
                        <ClipboardCheck className="size-5 text-accent" />
                        <h2 className="text-lg font-semibold">{t('settings.agentAccess.review.title', { count: pending.length })}</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-border bg-input p-2 hover:opacity-80 transition-opacity"
                        aria-label={t('common.close')}
                        title={t('common.close')}
                    >
                        <X className="size-5" />
                    </button>
                </div>
                <p className="px-5 pt-3 text-xs text-text-secondary">{t('settings.agentAccess.review.modalHint')}</p>
                <div className="flex-1 min-h-0 overflow-y-auto p-5">
                    <AgentReviewItems />
                </div>
            </div>
        </div>
    );
}
