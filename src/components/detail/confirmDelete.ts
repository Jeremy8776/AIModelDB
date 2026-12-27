/** The question before one record is deleted from its detail panel. */
import type { TFunction } from 'i18next';
import { showConfirmation } from '../../utils/confirmation';

export function confirmDelete(t: TFunction, title: string, name: string, onConfirm: () => void): void {
    showConfirmation({
        title,
        message: t('detailPanel.deleteMessageUndo', {
            defaultValue: 'Delete "{{name}}"? You can undo this for a few seconds. After that, a sync will not add it again.',
            name,
        }),
        type: 'danger',
        confirmText: t('common.delete'),
        onConfirm,
    });
}
