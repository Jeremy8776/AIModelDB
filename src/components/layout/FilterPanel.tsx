/**
 * The shell of the filters column and its controls, shared by the Models, MCP and Skills tabs.
 *
 * The user can fold the column away, and a wide window remembers that. In a narrow window the
 * filters stand above the list, so they always start folded there.
 */
import { useId, useState, type ReactNode } from 'react';
import { PanelLeftClose, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RoundCheckbox } from '../RoundCheckbox';
import { ThemedSelect } from '../ThemedSelect';

const STORAGE_KEY = 'aiModelDB_filtersFolded';
/** The `lg` breakpoint of Tailwind: from here the filters stand beside the list. */
const WIDE = 1024;

function startsOpen(): boolean {
    if (window.innerWidth < WIDE) return false;
    try {
        return localStorage.getItem(STORAGE_KEY) !== 'yes';
    } catch {
        return true;
    }
}

interface FilterPanelProps {
    children: ReactNode;
    /** True while some filter hides records. The folded column shows it. */
    hasFilters: boolean;
    onClear: () => void;
}

export function FilterPanel({ children, hasFilters, onClear }: FilterPanelProps) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(startsOpen);
    const bodyId = useId();

    const toggle = () => {
        setIsOpen(!isOpen);
        if (window.innerWidth < WIDE) return;
        try {
            localStorage.setItem(STORAGE_KEY, isOpen ? 'yes' : 'no');
        } catch { /* it stays folded until the app closes */ }
    };

    const sticky = 'lg:sticky lg:top-[calc(var(--titlebar-h)_+_4rem)] lg:self-start';
    if (!isOpen) {
        const label = t('filters.show', { defaultValue: 'Show filters' });
        return (
            <aside className={`w-full lg:w-auto flex-shrink-0 ${sticky}`}>
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={false}
                    aria-label={label}
                    title={label}
                    className="relative inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-bg-card p-2.5 text-sm font-medium text-text lg:w-auto"
                >
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                    <span className="lg:hidden">{t('filters.title')}</span>
                    {hasFilters && <span className="absolute -top-1 -end-1 size-2.5 rounded-full bg-accent" />}
                </button>
            </aside>
        );
    }

    const hide = t('filters.hide', { defaultValue: 'Hide filters' });
    return (
        <aside className={`w-full lg:w-64 xl:w-72 flex-shrink-0 ${sticky}`}>
            <div className="flex flex-col rounded-2xl border border-border bg-bg-card lg:max-h-[calc(100vh_-_100px_-_var(--filters-clear))]">
                <div className="flex items-center justify-between px-4 pb-3 pt-4">
                    <h2 className="text-lg font-semibold">{t('filters.title')}</h2>
                    <button type="button" onClick={toggle} aria-expanded={true} aria-controls={bodyId} aria-label={hide} title={hide} className="rounded p-1 text-text-secondary hover:text-text">
                        <PanelLeftClose className="size-4 rtl:rotate-180" aria-hidden="true" />
                    </button>
                </div>
                {/* Only this part scrolls, so the scrollbar stays inside the card and clear of its round corners. */}
                <div id={bodyId} className="mb-3 me-1 min-h-0 overflow-y-auto pb-1 pe-3 ps-4 pt-1">
                    {children}
                    <button
                        type="button"
                        onClick={onClear}
                        disabled={!hasFilters}
                        className="w-full rounded-xl border border-border bg-bg-input px-4 py-2 text-sm font-medium text-text transition-colors hover:border-accent disabled:opacity-50"
                    >
                        {t('filters.clearFilters')}
                    </button>
                </div>
            </div>
        </aside>
    );
}

export function FilterCheckbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <div onClick={() => onChange(!checked)} className="mb-4 flex cursor-pointer select-none items-center gap-3">
            <RoundCheckbox checked={checked} ariaLabel={label} onChange={onChange} />
            <span className="text-sm font-medium text-text">{label}</span>
        </div>
    );
}

interface FilterSelectProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: { value: string; label: string }[];
    /** A short line under the control. */
    note?: string;
}

export function FilterSelect({ label, value, onChange, options, note }: FilterSelectProps) {
    return (
        <FilterField label={label}>
            <ThemedSelect ariaLabel={label} value={value} onChange={onChange} options={options} />
            {note && <p className="mt-1 text-xs text-text-secondary">{note}</p>}
        </FilterField>
    );
}

export function FilterField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="mb-4">
            <div className="mb-2 text-sm font-medium text-text">{label}</div>
            {children}
        </div>
    );
}
