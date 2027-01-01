/**
 * The frame of one table row, shared by the three tabs: the click, the focus, the selection
 * box and the look of the open row. The caller gives the other five cells, each with
 * `role="gridcell"`, in the order of the columns.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RoundCheckbox } from '../RoundCheckbox';
import { ENTITY_GRID } from './entityGrid';

/** What the table tells a row about itself. */
export interface RowState<T> {
    /** Position in the list, from 0. */
    index: number;
    /** Open in the detail panel. */
    isActive: boolean;
    isSelected: boolean;
    /** 0 for the one row that the Tab key reaches. */
    tabIndex: 0 | -1;
    onOpen: (record: T) => void;
    onSelect: (record: T, selected: boolean) => void;
    onFocusRow: (index: number) => void;
}

interface EntityRowProps<T> extends RowState<T> {
    record: T;
    children: ReactNode;
}

export function EntityRow<T extends { name: string }>({
    record, index, isActive, isSelected, tabIndex, onOpen, onSelect, onFocusRow, children,
}: EntityRowProps<T>) {
    const { t } = useTranslation();
    const look = isActive
        ? 'border-accent/50 bg-accent/10 shadow-[0_0_15px_rgba(var(--accent-rgb,139,92,246),0.1)]'
        : 'border-border bg-bg-card';

    return (
        <div
            role="row"
            aria-rowindex={index + 2}
            aria-selected={isSelected}
            aria-current={isActive || undefined}
            tabIndex={tabIndex}
            onFocus={() => onFocusRow(index)}
            onClick={event => {
                if (!(event.target as HTMLElement).closest('button, input, [role="checkbox"]')) onOpen(record);
            }}
            // The scroll margins keep a row that gets the focus clear of the sticky header and the selection bar.
            className={`group/row relative ${ENTITY_GRID} w-full scroll-mb-24 scroll-mt-40 cursor-pointer rounded-xl border ${look} px-3 py-2 text-start transition hover:border-accent focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-accent`}
        >
            <div role="gridcell" className="flex h-full items-center justify-start ps-6">
                <RoundCheckbox
                    checked={isSelected}
                    onChange={checked => onSelect(record, checked)}
                    size="sm"
                    tabIndex={tabIndex}
                    ariaLabel={t('table.selectRow', { defaultValue: 'Select {{name}}', name: record.name })}
                />
            </div>
            {children}
        </div>
    );
}

/** The name cell of the MCP and Skills rows: the name over the id. */
export function NameCell({ name, id }: { name: string; id: string }) {
    return (
        <div role="gridcell" className="flex min-w-0 flex-col overflow-hidden text-start">
            <span dir="auto" className="max-w-full self-start truncate text-sm text-text" title={name}>{name}</span>
            <span dir="ltr" className="max-w-full self-start truncate text-xs text-text-subtle" title={id}>{id}</span>
        </div>
    );
}
