/**
 * The frame of the detail panel, shared by the three tabs: the buttons, the name, the id and
 * the description. The parts that differ come in as children.
 *
 * Only one panel is open at a time, so the id is unique. The Sketch theme and the script that
 * makes the README pictures (docs/art) find the panel by it.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Star, Trash2, X } from 'lucide-react';
import { confirmDelete } from './confirmDelete';
import { TEXT_SUBTLE } from './styles';

interface IconButtonProps {
    label: string;
    onClick: () => void;
    /** Given for a button that stays pressed. */
    pressed?: boolean;
    className?: string;
    children: ReactNode;
}

export function IconButton({ label, onClick, pressed, className = '', children }: IconButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            aria-pressed={pressed}
            title={label}
            className={`rounded-lg p-2 text-text-secondary hover:bg-bg-input hover:text-text ${className}`}
        >
            {children}
        </button>
    );
}

interface DetailShellProps {
    record: { id: string; name: string; description?: string | null; isFavorite?: boolean };
    /** The title of the question before a delete. */
    deleteTitle: string;
    /** Runs after the user says yes. The panel closes too. */
    onDelete: () => void;
    onToggleFavorite: () => void;
    onClose: () => void;
    /** More buttons, between the star and Delete. */
    actions?: ReactNode;
    /** Beside the name: a version, a type, a warning. */
    badges?: ReactNode;
    /** One line under the id. */
    summary?: ReactNode;
    /** Windows that open over the page, such as a large picture. */
    overlays?: ReactNode;
    children: ReactNode;
}

export function DetailShell({
    record, deleteTitle, onDelete, onToggleFavorite, onClose, actions, badges, summary, overlays, children,
}: DetailShellProps) {
    const { t } = useTranslation();
    return (
        <div id="model-detail-panel" className="flex h-full flex-col rounded-2xl border border-border bg-bg shadow-2xl lg:max-h-[calc(100vh-100px)]">
            <div className="flex-1 overflow-y-auto rounded-[inherit] bg-inherit p-5">
                {/* Stays at the top of a long panel, so Close is always in reach. */}
                <div className="sticky -top-3 z-10 -mx-5 -mt-5 mb-1 flex items-center justify-end gap-1 rounded-[inherit] bg-inherit px-5 pb-1 pt-5">
                    <IconButton
                        label={record.isFavorite ? t('common.removeFromFavorites') : t('common.addToFavorites')}
                        pressed={!!record.isFavorite}
                        onClick={onToggleFavorite}
                    >
                        <Star size={16} className={record.isFavorite ? 'fill-amber-500 text-amber-500' : ''} />
                    </IconButton>
                    {actions}
                    <IconButton
                        label={t('common.delete')}
                        className="hover:bg-red-500/10 hover:text-red-500"
                        onClick={() => confirmDelete(t, deleteTitle, record.name, () => {
                            onDelete();
                            onClose();
                        })}
                    >
                        <Trash2 size={16} />
                    </IconButton>
                    <IconButton label={t('common.close')} onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>

                {/* On its own line, so the buttons do not take the width of a long name. */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 dir="auto" className="min-w-0 break-words text-lg font-semibold">{record.name}</h2>
                    {badges}
                </div>
                <div dir="ltr" className={`mt-0.5 break-all font-mono text-[11px] rtl:text-right ${TEXT_SUBTLE}`}>{record.id}</div>
                {summary && <div className={`mt-1 flex flex-wrap items-center gap-2 text-sm ${TEXT_SUBTLE}`}>{summary}</div>}
                {record.description && (
                    <p dir="auto" className={`mt-2 whitespace-pre-wrap text-sm ${TEXT_SUBTLE}`}>{record.description}</p>
                )}
                {children}
            </div>
            {overlays}
        </div>
    );
}
