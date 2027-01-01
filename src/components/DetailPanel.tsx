/**
 * Detail panel of the open model. The frame is DetailShell, and each card is its own component
 * in `./detail/`. This file holds which picture is open in the lightbox.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag, Loader2, Pencil } from 'lucide-react';
import { Model } from '../types';
import { useImageContextMenu } from '../hooks/useImageContextMenu';
import { kfmt } from '../utils/format';
import { DetailShell, IconButton } from './detail/DetailShell';
import { LicenseSection } from './detail/LicenseSection';
import { PricingSection } from './detail/PricingSection';
import { MetaSection } from './detail/MetaSection';
import { GallerySection } from './detail/GallerySection';
import { ImageLightbox } from './detail/ImageLightbox';
import { ImageContextMenu } from './detail/ImageContextMenu';
import { useModelDetails } from './detail/useModelDetails';
import { DomainIcon } from './UI';

interface DetailPanelProps {
  model: Model;
  onClose: () => void;
  onDelete: () => void;
  onToggleFavorite: (model: Model) => void;
  onToggleNSFWFlag: (model: Model) => void;
  onToggleImageNSFW: (model: Model, imageUrl: string) => void;
  hideNSFW: boolean;
}

export function DetailPanel({ model, onClose, onDelete, onToggleFavorite, onToggleNSFWFlag, onToggleImageNSFW, hideNSFW }: DetailPanelProps) {
  const { t } = useTranslation();
  const { modelDetails, loadingDetails } = useModelDetails(model);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const { contextMenu, handleImageContextMenu, handleCopyImage, handleSaveImage, closeContextMenu } = useImageContextMenu();

  // Prefer fetched detail images; fall back to whatever the canonical record
  // stored in `model.images`, so sources without a details fetcher still show
  // previews. The gallery and the lightbox share this one list.
  const displayImages: string[] = modelDetails?.images?.length ? modelDetails.images : model.images ?? [];

  return (
    <DetailShell
      record={model}
      deleteTitle={t('detailPanel.deleteTitle')}
      onDelete={onDelete}
      onToggleFavorite={() => onToggleFavorite(model)}
      onClose={onClose}
      actions={(
        <>
          <IconButton
            label={model.isNSFWFlagged ? t('common.unflag') : t('common.flag')}
            pressed={!!model.isNSFWFlagged}
            onClick={() => onToggleNSFWFlag(model)}
          >
            <Flag size={16} className={model.isNSFWFlagged ? 'fill-red-500 text-red-500' : ''} />
          </IconButton>
          {/* The editor belongs to the page: see useWindowEvents. */}
          <IconButton label={t('common.edit')} onClick={() => window.dispatchEvent(new CustomEvent('edit-model', { detail: model }))}>
            <Pencil size={16} />
          </IconButton>
        </>
      )}
      summary={(
        <>
          <DomainIcon d={model.domain} />
          <span>{model.domain}</span>
          <span>· {t('detailPanel.downloadTotal', { defaultValue: '{{total}} downloads', total: kfmt(model.downloads) })}</span>
          {model.provider && <span>· {model.provider}</span>}
        </>
      )}
      overlays={(
        <>
          {selectedImageIndex !== null && displayImages.length > 0 && (
            <ImageLightbox
              images={displayImages}
              index={selectedImageIndex}
              setIndex={setSelectedImageIndex}
              label={model.name}
              flaggedImageUrls={model.flaggedImageUrls}
              hideNSFW={hideNSFW}
              onImageContextMenu={handleImageContextMenu}
            />
          )}
          {contextMenu && (
            <ImageContextMenu
              contextMenu={contextMenu}
              isFlagged={model.flaggedImageUrls?.includes(contextMenu.imageUrl)}
              onCopy={handleCopyImage}
              onSave={handleSaveImage}
              onToggleNSFW={imageUrl => {
                onToggleImageNSFW(model, imageUrl);
                closeContextMenu();
              }}
            />
          )}
        </>
      )}
    >
      {loadingDetails && (
        <div className="mt-3 flex items-center gap-2 text-sm text-blue-500">
          <Loader2 className="size-4 animate-spin" />
          <span>{t('detailPanel.loadingDetails')}</span>
        </div>
      )}
      <LicenseSection model={model} />
      <PricingSection model={model} />
      <MetaSection model={model} />
      <GallerySection
        images={displayImages}
        flaggedImageUrls={model.flaggedImageUrls}
        hideNSFW={hideNSFW}
        onOpen={setSelectedImageIndex}
        onImageContextMenu={handleImageContextMenu}
      />
    </DetailShell>
  );
}
