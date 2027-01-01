/**
 * Shown in place of the app when a stored list could not be read.
 *
 * Invariant: while this screen is up, the lists that failed are not saved (see `loadError` in
 * useModelPersistence and useEntityStore), so the records on disk stay as they are. Only the
 * second button of "Start with an empty list", or a restored backup, lets a save replace them.
 *
 * It asks in place: the themed confirmation dialog is part of the app, which is not shown.
 */
import { useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { HistoryItem } from '../hooks/useSyncHistory';
import { fmtDateTime } from '../utils/format';
import { ProblemActions } from './ProblemActions';

export interface UnreadableList {
    /** The name on its tab. */
    name: string;
    error: string;
    startEmpty: () => void;
}

interface Props {
    lists: UnreadableList[];
    /** The newest snapshot, when the models are what could not be read. */
    backup?: HistoryItem;
    /** Resolves to false when the backup cannot be read either. */
    onRestore: (id: string) => Promise<boolean>;
}

const BUTTON = 'inline-flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text hover:bg-bg-input';

export function DatabaseErrorScreen({ lists, backup, onRestore }: Props) {
    const { t } = useTranslation();
    const [asking, setAsking] = useState(false);
    const [restoreFailed, setRestoreFailed] = useState(false);
    const names = lists.map(list => list.name).join(', ');

    return (
        <div role="alertdialog" aria-modal="true" aria-labelledby="db-error-title" aria-describedby="db-error-text"
            className="flex min-h-screen items-center justify-center bg-bg p-8 text-text">
            <div className="w-full max-w-lg text-center">
                <Database className="mx-auto mb-4 size-14 text-accent" aria-hidden="true" />
                <h1 id="db-error-title" className="mb-2 text-xl font-semibold">{t('errors.dbTitle')}</h1>
                <p id="db-error-text" className="mb-2 text-sm text-text-secondary">{t('errors.dbMessage')}</p>
                <p className="mb-6 text-sm">{t('errors.dbLists', { lists: names })}</p>

                <div className="flex flex-col gap-3">
                    <button autoFocus type="button" onClick={() => window.location.reload()} className={BUTTON}>
                        <RefreshCw className="size-4" aria-hidden="true" />
                        {t('errors.tryAgain')}
                    </button>
                    {backup && (
                        <button type="button" className={BUTTON}
                            onClick={async () => setRestoreFailed(!await onRestore(backup.id))}>
                            {t('errors.dbRestore', { date: fmtDateTime(new Date(backup.timestamp).toISOString()), number: backup.modelCount.toLocaleString() })}
                        </button>
                    )}
                    {restoreFailed && <p role="alert" className="text-sm">{t('errors.dbRestoreFailed')}</p>}
                    {asking ? (
                        <div className="rounded-lg border border-border p-4 text-start">
                            <p className="text-sm">{t('errors.dbEmptyConfirm', { lists: names })}</p>
                            <div className="mt-3 flex justify-end gap-2">
                                <button autoFocus type="button" onClick={() => setAsking(false)} className={BUTTON}>{t('common.cancel')}</button>
                                <button type="button" onClick={() => lists.forEach(list => list.startEmpty())}
                                    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
                                    {t('errors.dbEmptyButton')}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <button type="button" onClick={() => setAsking(true)} className="text-xs text-text-secondary underline">
                            {t('errors.dbEmpty')}
                        </button>
                    )}
                </div>

                <details className="mt-6 text-start text-xs text-text-secondary">
                    <summary className="cursor-pointer">{t('errors.showDetails')}</summary>
                    {lists.map(list => <p key={list.name} className="mt-2 break-all font-mono">{list.name}: {list.error}</p>)}
                </details>
                <ProblemActions className="mt-4 justify-center text-text-secondary" details={lists.map(list => `${list.name}: ${list.error}`).join('\n')} />
            </div>
        </div>
    );
}
