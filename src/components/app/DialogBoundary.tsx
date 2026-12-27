/**
 * Keeps one broken dialog from taking the app down. Every dialog in
 * ModalManager sits in its own boundary: when one fails to render or to load,
 * a small dialog says so, and closing it closes the broken one and resets it.
 */
import { ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import { ErrorBoundary } from '../ErrorBoundary';

interface DialogBoundaryProps {
    /** For the log only. */
    name: string;
    onClose: () => void;
    children: ReactNode;
}

export function DialogBoundary({ name, onClose, children }: DialogBoundaryProps) {
    return (
        <ErrorBoundary name={name} onReset={onClose} fallback={reset => <BrokenDialog onClose={reset} />}>
            <Suspense fallback={null}>{children}</Suspense>
        </ErrorBoundary>
    );
}

function BrokenDialog({ onClose }: { onClose: () => void }) {
    const { t } = useTranslation();
    const dialogProps = useDialog(undefined, onClose);
    return (
        <div {...dialogProps} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl border border-border bg-bg-card text-text p-6 shadow-2xl">
                <div className="flex items-start gap-3">
                    <AlertTriangle aria-hidden="true" className="size-5 shrink-0 text-red-500 mt-0.5" />
                    <div>
                        <h2 className="text-base font-semibold">
                            {t('errors.dialogFailedTitle', { defaultValue: 'This window could not be shown' })}
                        </h2>
                        <p className="mt-1 text-sm text-text-secondary">
                            {t('errors.dialogFailedMessage', { defaultValue: 'Something went wrong in it. Your saved data has not changed. Close it and try again.' })}
                        </p>
                    </div>
                </div>
                <div className="mt-4 flex justify-end">
                    <button type="button" onClick={onClose} className="rounded-xl border border-border bg-bg-input px-4 py-2 text-sm hover:border-accent">
                        {t('common.close')}
                    </button>
                </div>
            </div>
        </div>
    );
}
