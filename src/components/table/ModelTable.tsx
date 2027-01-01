/** The Models table: its columns, and the note under the rows while more of them load. */
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Model } from '../../types';
import type { ModelSortKey } from '../../utils/filterLogic';
import { ModelRow } from '../ModelRow';
import { EntityTable, type TableProps } from './EntityTable';
import { LazyLoadSentinel } from './LazyLoadSentinel';

interface ModelTableProps extends TableProps<Model, ModelSortKey> {
    /** With "show all", more rows load when the end of the table comes into view. */
    hasMore: boolean;
    sentinelRef: RefObject<HTMLDivElement | null>;
    totalCount: number;
}

export function ModelTable({ hasMore, sentinelRef, totalCount, ...table }: ModelTableProps) {
    const { t } = useTranslation();
    return (
        <EntityTable
            {...table}
            label={t('entityTabs.models', { defaultValue: 'Models' })}
            totalRows={hasMore ? totalCount : undefined}
            columns={[
                { key: 'name', label: t('table.name'), first: 'asc' },
                { key: 'release_date', label: t('table.releaseDate'), first: 'desc' },
                { key: 'domain', label: t('table.domain'), first: 'asc' },
                { key: 'pricing', label: t('modelDetail.pricing'), first: 'asc' },
                { key: 'license', label: t('table.license'), first: 'asc' },
            ]}
            renderRow={(model, state) => <ModelRow m={model} {...state} />}
            footer={hasMore ? (
                <div className="p-2">
                    <LazyLoadSentinel sentinelRef={sentinelRef} displayCount={table.rows.length} totalCount={totalCount} theme={table.theme} />
                </div>
            ) : undefined}
        />
    );
}
