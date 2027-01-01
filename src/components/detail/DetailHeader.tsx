/**
 * Top block of the model detail panel: name, actions, id, summary line, description
 * and the on-demand "extended details" status.
 *
 * Edit and Delete go through window events ('edit-model', 'show-confirmation')
 * so this component needs no modal state of its own.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag, Loader2, Pencil, Star, Trash2, X } from 'lucide-react';
import { Model } from '../../types';
import { DomainIcon } from '../UI';
import { kfmt } from '../../utils/format';
import { confirmDelete } from './confirmDelete';
import { TEXT_SUBTLE as textSubtle } from './styles';

interface DetailHeaderProps {
  model: Model;
  loadingDetails: boolean;
  onClose: () => void;
  onDelete: (modelId: string) => void;
  onToggleFavorite?: (model: Model) => void;
  onToggleNSFWFlag?: (model: Model) => void;
}

interface IconButtonProps {
  label: string;
  onClick: () => void;
  /** Given for a button that stays pressed. */
  pressed?: boolean;
  className?: string;
  children: ReactNode;
}

function IconButton({ label, onClick, pressed, className = '', children }: IconButtonProps) {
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

export function DetailHeader({ model, loadingDetails, onClose, onDelete, onToggleFavorite, onToggleNSFWFlag }: DetailHeaderProps) {
  const { t } = useTranslation();

  return (
    <div>
      <div className="mb-2 flex items-center justify-end gap-1">
        {onToggleFavorite && (
          <IconButton
            label={model.isFavorite ? t('common.removeFromFavorites') : t('common.addToFavorites')}
            pressed={!!model.isFavorite}
            onClick={() => onToggleFavorite(model)}
          >
            <Star size={16} className={model.isFavorite ? 'fill-amber-500 text-amber-500' : ''} />
          </IconButton>
        )}
        {onToggleNSFWFlag && (
          <IconButton
            label={model.isNSFWFlagged ? t('common.unflag') : t('common.flag')}
            pressed={!!model.isNSFWFlagged}
            onClick={() => onToggleNSFWFlag(model)}
          >
            <Flag size={16} className={model.isNSFWFlagged ? 'fill-red-500 text-red-500' : ''} />
          </IconButton>
        )}
        <IconButton label={t('common.edit')} onClick={() => window.dispatchEvent(new CustomEvent('edit-model', { detail: model }))}>
          <Pencil size={16} />
        </IconButton>
        <IconButton
          label={t('common.delete')}
          className="hover:bg-red-500/10 hover:text-red-500"
          onClick={() => confirmDelete(t, t('detailPanel.deleteTitle'), model.name, () => {
            onDelete(model.id);
            onClose();
          })}
        >
          <Trash2 size={16} />
        </IconButton>
        <IconButton label={t('common.close')} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>

      <h2 dir="auto" className="break-words text-lg font-semibold">{model.name}</h2>
      <div dir="ltr" className={`mt-0.5 break-all font-mono text-[11px] rtl:text-right ${textSubtle}`}>{model.id}</div>
      <div className={`mt-1 flex items-center gap-2 text-sm ${textSubtle} flex-wrap`}>
        <DomainIcon d={model.domain} />
        <span>{model.domain}</span>
        <span>· {t('detailPanel.downloadTotal', { defaultValue: '{{total}} downloads', total: kfmt(model.downloads) })}</span>
        {model.provider && <span>· {model.provider}</span>}
      </div>
      {model.description && (
        <p dir="auto" className={`mt-2 text-sm ${textSubtle} whitespace-pre-wrap`}>{model.description}</p>
      )}

      {loadingDetails && (
        <div className="mt-3 flex items-center gap-2 text-sm text-blue-500">
          <Loader2 className="size-4 animate-spin" />
          <span>{t('detailPanel.loadingDetails')}</span>
        </div>
      )}
    </div>
  );
}
