
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { History, RotateCcw, Trash2, HardDrive, AlertTriangle } from 'lucide-react';
import { useSyncHistory, HistoryItem } from '../../hooks/useSyncHistory';
import type { SnapshotKind, SnapshotRecords } from '../../services/storage/snapshots';
import { clearSyncCursors } from '../../services/sync/syncCursor';
import { restoreMCPServers, restoreSkills } from '../../utils/entityMerge';
import { restoreStoredModels } from '../../utils/storedModelRepair';
import { showAlert, showConfirmation } from '../../utils/confirmation';

/** The three lists of the app, each with the way to replace it. */
export type DatabaseLists = {
    [K in SnapshotKind]: { items: SnapshotRecords[K][]; replace: (records: SnapshotRecords[K][]) => void };
};

interface HistorySectionProps {
    lists: DatabaseLists;
    isSyncing: boolean;
    addConsoleLog: (msg: string) => void;
}

const KINDS: SnapshotKind[] = ['model', 'mcp_server', 'skill'];

/** An old snapshot gets the same clean-up as a list read at startup. */
const REPAIR: { [K in SnapshotKind]: (records: SnapshotRecords[K][]) => SnapshotRecords[K][] } = {
    model: restoreStoredModels, mcp_server: restoreMCPServers, skill: restoreSkills,
};

/**
 * Settings > History: a snapshot holds one list. Restoring saves the current list first, and the
 * next sync then reads its sources in full, or records added since the snapshot would never return.
 */
export function HistorySection({ lists, isSyncing, addConsoleLog }: HistorySectionProps) {
    const { t } = useTranslation();
    const { history, snapshotList, readSnapshot, clearHistory, deleteSnapshot } = useSyncHistory();
    const [confirmClear, setConfirmClear] = useState(false);
    // A dialog can stay open while an agent edits a list: the backup must hold the list as it is then.
    const listsNow = useRef(lists);
    listsNow.current = lists;
    const kindLabels: Record<SnapshotKind, string> = { model: t('entityTabs.models'), mcp_server: t('entityTabs.mcp'), skill: t('entityTabs.skills') };

    const handleCreateSnapshot = async () => {
        let allSaved = true;
        for (const kind of KINDS) {
            if (lists[kind].items.length > 0 && !await snapshotList(kind, lists[kind].items, t('settings.history.manualSnapshot'), 'manual')) allSaved = false;
        }
        if (allSaved) {
            addConsoleLog(t('settings.history.createdManual'));
            return;
        }
        showAlert(t('backup.failedTitle', { defaultValue: 'No backup could be saved' }), {
            message: t('settings.history.createFailed', { defaultValue: 'The snapshot is not saved. The disk may be full. Delete old snapshots or free some space, then try again.' }),
            confirmText: t('common.ok'),
        });
    };

    const restore = async <K extends SnapshotKind>(kind: K, item: HistoryItem) => {
        const records = await readSnapshot<SnapshotRecords[K]>(item.id);
        if (!records) {
            addConsoleLog(t('settings.history.restoreFailed', { id: item.id }));
            showAlert(t('settings.history.restoreFailedTitle', { defaultValue: 'The snapshot could not be restored' }), {
                message: t('settings.history.restoreFailedMessage', { defaultValue: 'Your current data did not change.' }),
                confirmText: t('common.ok'),
            });
            return;
        }
        const replace = () => {
            lists[kind].replace(REPAIR[kind](records));
            clearSyncCursors();
            addConsoleLog(t('settings.history.restored', { desc: `${kindLabels[kind]}, ${item.dateStr}` }));
        };
        const current = listsNow.current[kind].items;
        if (current.length === 0 || await snapshotList(kind, current, t('settings.history.beforeRestore', { defaultValue: 'Before a restore' }), 'restore', item.id)) {
            replace();
            return;
        }
        showConfirmation({
            title: t('backup.failedTitle', { defaultValue: 'No backup could be saved' }),
            message: t('backup.failedMessage', { defaultValue: 'If you go on, you cannot go back to the database as it is now. The disk may be full. Go on without a backup?' }),
            confirmText: t('backup.continueWithout', { defaultValue: 'Go on without a backup' }),
            cancelText: t('common.cancel'),
            onConfirm: replace,
        });
    };

    const handleRestore = (item: HistoryItem) => {
        const kind = item.kind ?? 'model';
        showConfirmation({
            title: t('settings.history.restore'),
            message: t('settings.history.confirmRestore', {
                defaultValue: 'Replace the current list ({{list}}) with the snapshot from {{date}}? The current list is saved to History first.',
                list: kindLabels[kind], date: item.dateStr,
            }),
            confirmText: t('settings.history.restore'),
            cancelText: t('common.cancel'),
            onConfirm: () => restore(kind, item),
        });
    };

    const formatBytes = (bytes: number) => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-lg font-medium">{t('settings.history.title')}</h3>
                    <p className="text-sm text-text-secondary">
                        {t('settings.history.description')}
                    </p>
                </div>
                <button
                    onClick={handleCreateSnapshot}
                    className="flex items-center gap-2 px-3 py-2 bg-accent text-white rounded-lg hover:bg-accent/90 transition-colors text-sm"
                >
                    <HardDrive size={16} />
                    {t('settings.history.createSnapshot')}
                </button>
            </div>

            <div className="border border-border rounded-lg overflow-hidden bg-bg-card">
                <div className="bg-bg-input px-4 py-3 border-b border-border flex justify-between items-center">
                    <span className="text-xs font-semibold uppercase tracking-wider text-text-subtle">{t('settings.history.recentSnapshots')}</span>
                    {history.length > 0 && (
                        <button
                            onClick={() => {
                                if (confirmClear) {
                                    clearHistory();
                                    setConfirmClear(false);
                                    addConsoleLog(t('settings.history.clearedAll'));
                                } else {
                                    setConfirmClear(true);
                                    setTimeout(() => setConfirmClear(false), 3000);
                                }
                            }}
                            className={`text-xs px-2 py-1 rounded transition-colors flex items-center gap-1 ${confirmClear ? 'bg-red-600 text-white' : 'text-red-500 hover:bg-red-500/10'}`}
                        >
                            <Trash2 size={12} />
                            {confirmClear ? t('settings.history.clickToConfirm') : t('settings.history.clearAll')}
                        </button>
                    )}
                </div>

                {history.length === 0 ? (
                    <div className="p-8 text-center text-text-subtle">
                        <History className="mx-auto h-10 w-10 mb-2 opacity-50" />
                        <p>{t('settings.history.noSnapshots')}</p>
                        <p className="text-xs mt-1">{t('settings.history.autoCreatedHint')}</p>
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {history.map((item) => (
                            <div key={item.id} className="p-4 flex items-center justify-between hover:bg-bg-input/50 transition-colors">
                                <div className="flex items-start gap-3">
                                    <div className="mt-1 p-2 bg-accent/10 text-accent rounded-full">
                                        <History size={16} />
                                    </div>
                                    <div>
                                        <h4 className="text-sm font-medium">{item.description}</h4>
                                        <div className="flex items-center gap-2 mt-1 text-xs text-text-subtle">
                                            <span>{item.dateStr}</span>
                                            <span>•</span>
                                            <span>{kindLabels[item.kind ?? 'model']}: {item.modelCount.toLocaleString()}</span>
                                            <span>•</span>
                                            <span>{formatBytes(item.sizeBytes)}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => handleRestore(item)}
                                        disabled={isSyncing}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-bg-input hover:bg-bg-elevated rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                                        title={isSyncing ? t('settings.history.waitForSync', { defaultValue: 'You can restore when the sync has finished' }) : t('settings.history.restore')}
                                    >
                                        <RotateCcw size={14} />
                                        {t('settings.history.restore')}
                                    </button>
                                    <button
                                        onClick={() => deleteSnapshot(item.id)}
                                        className="p-1.5 text-text-subtle hover:text-red-500 rounded-md transition-colors"
                                        title={t('settings.history.deleteSnapshot', { defaultValue: 'Delete snapshot' })}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="flex items-start gap-2 text-xs text-yellow-500 bg-yellow-500/10 p-3 rounded-lg border border-yellow-500/20">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <p>
                    {t('settings.history.warning')}
                </p>
            </div>
        </div>
    );
}
