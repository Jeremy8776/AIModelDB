/**
 * The selected records of one tab, and what the selection bar does with them: delete with
 * undo, and export. The detail panel deletes its one record here too.
 *
 * Invariants:
 *  - A selection made on several pages, or with several searches, stays together.
 *  - Only records that are still in the list count as selected. A sync, an agent or another
 *    delete may have removed some.
 *  - A delete goes through the ignore list (`remove`), and the undo takes it back (`putBack`).
 */
import { useCallback, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { UndoToastData } from '../components/toasts/UndoToast';
import type { EntityType } from '../types';
import { showConfirmation } from '../utils/confirmation';
import type { Records } from '../utils/searchMatch';

/** How the app tells the user, and the log, what happened. */
export interface Feedback {
    setUndoToast: (toast: UndoToastData | null) => void;
    addConsoleLog: (message: string) => void;
}

interface SelectionOptions<K extends EntityType> extends Feedback {
    tab: K;
    records: Records[K][];
    pageItems: Records[K][];
    /** Takes the records out of the list, and keeps a sync from bringing them back. */
    remove: (records: Records[K][]) => void;
    putBack: (records: Records[K][]) => void;
    save: (records: Records[K][]) => void;
}

interface Words {
    question: (t: TFunction, count: number) => string;
    deleted: (t: TFunction, count: number) => string;
    /** For the log, which is English. */
    noun: string;
}

const WORDS: Record<EntityType, Words> = {
    models: {
        question: (t, count) => t('confirmations.deleteSelected', { defaultValue: 'Are you sure you want to delete {{count}} selected models?', defaultValue_one: 'Are you sure you want to delete {{count}} selected model?', count }),
        deleted: (t, count) => t('toast.deletedModels', { defaultValue: 'Deleted {{count}} models', defaultValue_one: 'Deleted {{count}} model', count }),
        noun: 'models',
    },
    mcp: {
        question: (t, count) => t('confirmations.deleteSelectedServers', { defaultValue: 'Are you sure you want to delete {{count}} selected MCP servers?', defaultValue_one: 'Are you sure you want to delete {{count}} selected MCP server?', count }),
        deleted: (t, count) => t('toast.deletedServers', { defaultValue: 'Deleted {{count}} MCP servers', defaultValue_one: 'Deleted {{count}} MCP server', count }),
        noun: 'MCP servers',
    },
    skills: {
        question: (t, count) => t('confirmations.deleteSelectedSkills', { defaultValue: 'Are you sure you want to delete {{count}} selected skills?', defaultValue_one: 'Are you sure you want to delete {{count}} selected skill?', count }),
        deleted: (t, count) => t('toast.deletedSkills', { defaultValue: 'Deleted {{count}} skills', defaultValue_one: 'Deleted {{count}} skill', count }),
        noun: 'skills',
    },
};

const UNDO_MS = 5000;

export function useRecordSelection<K extends EntityType>({
    tab, records, pageItems, remove, putBack, save, setUndoToast, addConsoleLog,
}: SelectionOptions<K>) {
    type T = Records[K];
    const { t } = useTranslation();
    const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

    /** In the order in which the user picked them. */
    const selected = useMemo(() => {
        if (selectedIds.size === 0) return [];
        const byId = new Map(records.map(record => [record.id, record]));
        return [...selectedIds].flatMap<T>(id => byId.get(id) ?? []);
    }, [records, selectedIds]);

    const change = useCallback((changed: T[], on: boolean) => setSelectedIds(current => {
        const next = new Set(current);
        for (const { id } of changed) {
            if (on) next.add(id);
            else next.delete(id);
        }
        return next;
    }), []);

    const select = useCallback((record: T, on: boolean) => change([record], on), [change]);
    /** The box in the table header: this page only, so what is selected on other pages stays. */
    const selectPage = useCallback((on: boolean) => change(pageItems, on), [change, pageItems]);
    const clear = useCallback(() => setSelectedIds(new Set()), []);

    const deleteWithUndo = useCallback((doomed: T[]) => {
        remove(doomed);
        change(doomed, false);
        setUndoToast({
            message: doomed.length === 1
                ? t('detailPanel.deletedNamed', { defaultValue: 'Deleted "{{name}}"', name: doomed[0].name })
                : WORDS[tab].deleted(t, doomed.length),
            onUndo: () => putBack(doomed),
            duration: UNDO_MS,
        });
    }, [tab, remove, putBack, change, setUndoToast, t]);

    /**
     * Deletes the selected records after the user says yes.
     *
     * `shown` is the filtered list. Selected records outside it cannot be seen, so the
     * question says how many there are and offers to leave them alone.
     */
    const deleteSelected = useCallback((shown: T[]) => {
        if (selected.length === 0) return;
        const shownIds = new Set(shown.map(record => record.id));
        const visible = selected.filter(record => shownIds.has(record.id));
        const hidden = selected.length - visible.length;

        const run = (doomed: T[]) => {
            deleteWithUndo(doomed);
            addConsoleLog(`Bulk deleted ${doomed.length} ${WORDS[tab].noun}.`);
        };
        showConfirmation({
            title: WORDS[tab].question(t, selected.length),
            message: hidden > 0
                ? t('confirmations.deleteSelectedHidden', { defaultValue: 'Your filters hide {{hidden}} of them. They would be deleted too.', hidden })
                : undefined,
            type: 'danger',
            confirmText: hidden > 0
                ? t('confirmations.deleteAllSelected', { defaultValue: 'Delete all {{total}}', total: selected.length })
                : t('common.delete'),
            alternative: hidden > 0 && visible.length > 0
                ? {
                    text: t('confirmations.deleteVisibleOnly', { defaultValue: 'Delete only the {{visible}} shown', visible: visible.length }),
                    onConfirm: () => run(visible),
                }
                : undefined,
            onConfirm: () => run(selected),
        });
    }, [tab, selected, deleteWithUndo, addConsoleLog, t]);

    const exportSelected = useCallback(() => {
        save(selected);
        addConsoleLog(`Exported ${selected.length} ${WORDS[tab].noun}.`);
    }, [tab, selected, save, addConsoleLog]);

    return { selectedIds, selected, select, selectPage, clear, deleteWithUndo, deleteSelected, exportSelected };
}

/** What a table needs to show and change the selection. */
export type RecordSelection<K extends EntityType> = ReturnType<typeof useRecordSelection<K>>;
