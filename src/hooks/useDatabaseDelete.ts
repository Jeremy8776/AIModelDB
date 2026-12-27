/**
 * "Delete database", the same from every button that offers it.
 *
 * A button calls `requestDatabaseDelete()`. The one listener, mounted next to
 * the three lists, asks for confirmation and then clears models, MCP servers
 * and skills. Settings and API keys stay.
 *
 * Invariants:
 *  - Running syncs stop first, or they would fill the lists again.
 *  - No page reload afterwards: the MCP and skill lists save with a delay, and a
 *    reload could beat them and bring the deleted records back.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { showConfirmation } from '../utils/confirmation';

const REQUEST_EVENT = 'request-database-delete';

export function requestDatabaseDelete(): void {
    window.dispatchEvent(new CustomEvent(REQUEST_EVENT));
}

interface DatabaseDeleteActions {
    stopSyncs: () => void;
    clearServers: () => void;
    clearSkills: () => void;
    log: (message: string) => void;
}

export function useDatabaseDelete(actions: DatabaseDeleteActions): void {
    const { t } = useTranslation();
    const latest = useRef(actions);
    useEffect(() => {
        latest.current = actions;
    });

    useEffect(() => {
        const ask = () => showConfirmation({
            title: t('confirmations.deleteDatabaseTitle'),
            message: t('confirmations.deleteDatabaseMessage'),
            type: 'danger',
            confirmText: t('confirmations.deleteDatabaseConfirm'),
            onConfirm: () => {
                const { stopSyncs, clearServers, clearSkills, log } = latest.current;
                stopSyncs();
                window.dispatchEvent(new CustomEvent('hard-reset')); // models (useModelPersistence)
                clearServers();
                clearSkills();
                log('Deleted all local database data.');
            },
        });
        window.addEventListener(REQUEST_EVENT, ask);
        return () => window.removeEventListener(REQUEST_EVENT, ask);
    }, [t]);
}
