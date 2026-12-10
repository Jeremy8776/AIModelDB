/**
 * Top block of the model detail panel: name, id, summary line, description,
 * the on-demand "extended details" status, and the action buttons.
 *
 * Edit and Delete go through window events ('edit-model', 'show-confirmation')
 * so this component needs no modal state of its own.
 */
import { useTranslation } from 'react-i18next';
import { ExternalLink, Loader2, Star, Flag } from 'lucide-react';
import { Model } from '../../types';
import { DomainIcon } from '../UI';
import { kfmt } from '../../utils/format';
import { handleExternalLink, safeHref } from '../../utils/external-links';
import { CivitasBayDetails } from '../../services/api/fetchers/image-platforms/civitas-bay-details';
import { hasSource } from '../../utils/sourceHelpers';
import { TEXT_SUBTLE as textSubtle, BG_INPUT as bgInput } from './styles';

interface DetailHeaderProps {
  model: Model;
  modelDetails: CivitasBayDetails | null;
  loadingDetails: boolean;
  onClose: () => void;
  onDelete: (modelId: string) => void;
  onToggleFavorite?: (model: Model) => void;
  onToggleNSFWFlag?: (model: Model) => void;
}

export function DetailHeader({ model, modelDetails, loadingDetails, onClose, onDelete, onToggleFavorite, onToggleNSFWFlag }: DetailHeaderProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-start justify-between">
      <div className="max-w-[85%] min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold truncate" title={model.name}>{model.name}</h2>
        </div>
        <div className={`mt-0.5 text-[11px] font-mono break-all ${textSubtle} opacity-70`} title={model.id}>{model.id}</div>
        <div className={`mt-1 flex items-center gap-2 text-sm ${textSubtle} flex-wrap`}>
          <DomainIcon d={model.domain} />
          <span>{model.domain}</span>
          <span>· {kfmt(model.downloads || 0)} downloads</span>
          {model.provider && <span>· {model.provider}</span>}
        </div>
        {model.description && (
          <p className={`mt-2 text-sm ${textSubtle} whitespace-pre-wrap`}>{model.description}</p>
        )}

        {/* Extended Details (CivitasBay/HF) */}
        {(hasSource(model, 'CivitasBay') || hasSource(model, 'HuggingFace')) && (
          <div className="mt-3">
            {loadingDetails && (
              <div className="flex items-center gap-2 text-sm text-blue-500">
                <Loader2 className="size-4 animate-spin" />
                <span>{t('detailPanel.loadingDetails')}</span>
              </div>
            )}
            {modelDetails?.civitaiUrl && (
              <a
                href={safeHref(modelDetails.civitaiUrl)}
                onClick={(e) => handleExternalLink(e, modelDetails.civitaiUrl!)}
                className="mt-2 inline-flex items-center gap-1 text-sm text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300"
              >
                {t('detailPanel.viewOnCivitAI')} <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {onToggleFavorite && (
          <button
            onClick={() => onToggleFavorite(model)}
            className={`flex items-center gap-1 rounded-xl ${bgInput} px-3 py-1 text-xs whitespace-nowrap transition-all duration-150 active:scale-90 ${model.isFavorite ? 'text-amber-500 bg-amber-50 dark:bg-amber-900/30 ring-1 ring-amber-500/30' : 'hover:bg-amber-50 dark:hover:bg-amber-900/20'}`}
            title={model.isFavorite ? t('common.removeFromFavorites') : t('common.addToFavorites')}
          >
            <Star className={`size-3 transition-transform duration-150 ${model.isFavorite ? 'fill-current scale-110' : ''}`} />
            {model.isFavorite ? t('common.favorited') : t('common.favorite')}
          </button>
        )}
        {onToggleNSFWFlag && (
          <button
            onClick={() => onToggleNSFWFlag(model)}
            className={`flex items-center gap-1 rounded-xl ${bgInput} px-3 py-1 text-xs whitespace-nowrap transition-all duration-150 active:scale-90 ${model.isNSFWFlagged ? 'text-red-500 bg-red-50 dark:bg-red-900/30 ring-1 ring-red-500/30' : 'hover:bg-red-50 dark:hover:bg-red-900/20'}`}
            title={model.isNSFWFlagged ? t('common.unflag') : t('common.flag')}
          >
            <Flag className={`size-3 transition-transform duration-150 ${model.isNSFWFlagged ? 'fill-current scale-110' : ''}`} />
            {model.isNSFWFlagged ? t('common.flagged') : t('common.flag')}
          </button>
        )}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('edit-model', { detail: model }))}
          className={`rounded-xl ${bgInput} px-3 py-1 text-xs whitespace-nowrap`}
        >
          {t('common.edit')}
        </button>
        <button
          onClick={() => {
            if (!model?.id) return;
            window.dispatchEvent(new CustomEvent('show-confirmation', {
              detail: {
                title: t('detailPanel.deleteTitle'),
                message: t('detailPanel.deleteMessage', { name: model.name }),
                onConfirm: () => {
                  onDelete(model.id);
                  onClose();
                }
              }
            }));
          }}
          className={`rounded-xl ${bgInput} px-3 py-1 text-xs whitespace-nowrap`}
        >
          {t('common.delete')}
        </button>
        <button
          onClick={onClose}
          className={`rounded-xl ${bgInput} px-3 py-1 text-xs whitespace-nowrap`}
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  );
}
