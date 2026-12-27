/**
 * Asks a yes or no question in the app's own dialog and waits for the answer.
 *
 * `ask` always settles. It resolves to false on Cancel, on Escape, when `signal` aborts, and
 * when another message takes the place of the question (only one dialog shows at a time).
 * So a job that waits for an answer never hangs.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useModal } from '../context/ModalContext';
import type { ConfirmationToastData } from './useModalState';

export type Question = Omit<ConfirmationToastData, 'onConfirm' | 'onCancel'>;
export type AskUser = (question: Question, signal?: AbortSignal) => Promise<boolean>;

export function useAskUser(): AskUser {
    const { confirmationToast, setConfirmationToast } = useModal();
    const open = useRef<{ toast: ConfirmationToastData; replaced: () => void } | null>(null);

    useEffect(() => {
        if (open.current && confirmationToast !== open.current.toast) open.current.replaced();
    }, [confirmationToast]);

    return useCallback((question, signal) => new Promise<boolean>(resolve => {
        if (signal?.aborted) {
            resolve(false);
            return;
        }
        const settle = (agreed: boolean) => {
            open.current = null;
            signal?.removeEventListener('abort', onAbort);
            resolve(agreed);
        };
        const answer = (agreed: boolean) => {
            settle(agreed);
            setConfirmationToast(null);
        };
        const onAbort = () => answer(false);
        signal?.addEventListener('abort', onAbort, { once: true });
        const toast: ConfirmationToastData = { type: 'confirm', ...question, onConfirm: () => answer(true), onCancel: () => answer(false) };
        open.current?.replaced();
        open.current = { toast, replaced: () => settle(false) };
        setConfirmationToast(toast);
    }), [setConfirmationToast]);
}
