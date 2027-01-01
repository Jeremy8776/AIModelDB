/** A column title that sorts the list. Shared by the Models, MCP and Skills headers. */
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { SortDirection } from '../../utils/compare';

interface SortButtonProps {
    label: string;
    hint?: string;
    /** The direction while this column sorts the list, else null. */
    active: SortDirection | null;
    /** What the first click does: A to Z for text, newest first for a date, cheapest first for a price. */
    first: SortDirection;
    onSort: (direction: SortDirection) => void;
}

export function SortButton({ label, hint, active, first, onSort }: SortButtonProps) {
    const Icon = active === 'asc' ? ArrowUp : active === 'desc' ? ArrowDown : ArrowUpDown;
    return (
        <button
            type="button"
            onClick={() => onSort(active ? (active === 'asc' ? 'desc' : 'asc') : first)}
            className={`flex max-w-full items-center gap-1 transition-colors cursor-pointer hover:text-accent ${active ? 'text-accent' : ''}`}
            title={hint}
        >
            <span className="truncate">{label}</span>
            <Icon aria-hidden="true" className={`h-3 w-3 shrink-0 ${active ? '' : 'opacity-50'}`} />
        </button>
    );
}
