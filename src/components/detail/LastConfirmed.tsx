/** The day a source last sent this record. Nothing when no sync since this version has brought it. */
import { useTranslation } from 'react-i18next';
import { lastConfirmed, useRecordHistory } from '../../services/recordHistory';
import type { EntityType } from '../../types';
import { fmtDate } from '../../utils/format';
import type { MergeableRecord } from '../../utils/recordIds';

export function LastConfirmed({ kind, record }: { kind: EntityType; record: MergeableRecord }) {
    const { t } = useTranslation();
    const at = lastConfirmed(useRecordHistory(), kind, record);
    if (!at) return null;
    return (
        <p className="mt-1 text-xs text-text-secondary" title={t('detailPanel.lastConfirmedHint', { defaultValue: 'The last time a source sent this record. Most sources only send what has changed.' })}>
            {t('detailPanel.lastConfirmed', { defaultValue: 'Last confirmed by a source on {{date}}', date: fmtDate(at) })}
        </p>
    );
}
