/**
 * Thumbnail grid of the model detail panel. Clicking a thumbnail opens the
 * lightbox at that image. Renders nothing when there are no images.
 */
import React, { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import ThemeContext from '../../context/ThemeContext';
import { GalleryImage } from './GalleryImage';
import { TEXT_SUBTLE as textSubtle } from './styles';

interface GallerySectionProps {
  images: string[];
  flaggedImageUrls?: string[];
  hideNSFW: boolean;
  onOpen: (index: number) => void;
  onImageContextMenu: (e: React.MouseEvent, imageUrl: string) => void;
}

export function GallerySection({ images, flaggedImageUrls, hideNSFW, onOpen, onImageContextMenu }: GallerySectionProps) {
  const { theme } = useContext(ThemeContext);
  const { t } = useTranslation();

  if (images.length === 0) return null;

  return (
    <section className={`mt-4 rounded-xl border p-4`}
      style={{ borderColor: theme === 'dark' ? '#27272a' : '#e4e4e7' }}>
      <div className="mb-2 flex items-center gap-2">
        <strong className="text-sm">{t('detailPanel.gallery', 'Gallery')}</strong>
        <span className={`text-xs ${textSubtle}`}>({images.length})</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {images.map((imgUrl, i) => (
          <div key={i} className="relative aspect-square overflow-hidden rounded-lg group empty:hidden">
            <GalleryImage
              src={imgUrl}
              alt={t('detailPanel.previewAlt', { defaultValue: 'Preview {{index}}', index: i + 1 })}
              onClick={() => onOpen(i)}
              onContextMenu={(e) => onImageContextMenu(e, imgUrl)}
              isFlagged={flaggedImageUrls?.includes(imgUrl)}
              hideNSFW={hideNSFW}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
