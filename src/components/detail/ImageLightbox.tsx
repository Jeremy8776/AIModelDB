/**
 * Full-screen image and video viewer for the model detail panel, rendered in a
 * portal on document.body.
 *
 * Invariants:
 *  - The parent mounts this only while an image is selected and `images` is not
 *    empty, so `images[index]` always exists.
 *  - `useDialog` keys on the root element, so focus moves in on mount and goes
 *    back to the gallery when the lightbox unmounts.
 *  - Escape closes (useDialog); Left and Right wrap around the list.
 */
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, ChevronLeft, ChevronRight, EyeOff } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import { isVideoUrl } from '../../utils/media';

interface ImageLightboxProps {
  images: string[];
  index: number;
  setIndex: React.Dispatch<React.SetStateAction<number | null>>;
  /** Accessible name for the dialog (the model name). */
  label?: string;
  flaggedImageUrls?: string[];
  hideNSFW: boolean;
  onImageContextMenu: (e: React.MouseEvent, imageUrl: string) => void;
}

export function ImageLightbox({ images, index, setIndex, label, flaggedImageUrls, hideNSFW, onImageContextMenu }: ImageLightboxProps) {
  const { t } = useTranslation();
  const dialogProps = useDialog(label, () => setIndex(null));

  useEffect(() => {
    if (images.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setIndex((prev) =>
          prev === null ? null : (prev + 1) % images.length
        );
      } else if (e.key === 'ArrowLeft') {
        setIndex((prev) =>
          prev === null ? null : (prev - 1 + images.length) % images.length
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [index, images, setIndex]);

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (images.length > 0 && index !== null) {
      setIndex((index + 1) % images.length);
    }
  };

  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (images.length > 0 && index !== null) {
      setIndex((index - 1 + images.length) % images.length);
    }
  };

  return createPortal(
    <div
      // Always left to right: the arrow keys, the arrow buttons and the strip then agree.
      dir="ltr"
      {...dialogProps} className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/45 backdrop-blur-md animate-in fade-in duration-200"
      onClick={() => setIndex(null)}
    >
      {/* Close Button */}
      <button aria-label={t('common.close')}
        className="absolute top-4 right-4 z-50 p-2 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition-all"
        onClick={(e) => {
          e.stopPropagation();
          setIndex(null);
        }}
      >
        <X className="size-8" />
      </button>

      {/* Main Image View Area */}
      <div className="relative flex-1 w-full flex items-center justify-center p-8 min-h-0 overflow-hidden">
        {/* Previous Button */}
        {images.length > 1 && (
          <button aria-label={t('common.back')}
            className="absolute left-4 top-1/2 -translate-y-1/2 p-3 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition-all z-10"
            onClick={handlePrevImage}
          >
            <ChevronLeft className="size-10" />
          </button>
        )}

        {/* Image/Video View */}
        {(() => {
          const currentSrc = images[index];
          const isVideo = isVideoUrl(currentSrc);

          if (isVideo) {
            const videoIsFlagged = flaggedImageUrls?.includes(currentSrc);
            return (
              <div className="relative">
                <video
                  key={index}
                  src={currentSrc}
                  className="max-h-full max-w-full rounded-lg shadow-2xl object-contain animate-in zoom-in-95 duration-200 select-none"
                  onClick={(e) => e.stopPropagation()}
                  onContextMenu={(e) => onImageContextMenu(e, currentSrc)}
                  controls
                  autoPlay
                  loop
                />
                {videoIsFlagged && hideNSFW && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-900/95 rounded-lg">
                    <EyeOff className="size-24 text-zinc-500" />
                  </div>
                )}
              </div>
            );
          }

          const imgIsFlagged = flaggedImageUrls?.includes(currentSrc);
          return (
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <img
                key={index}
                src={currentSrc}
                alt={t('detailPanel.previewAlt', { defaultValue: 'Preview {{index}}', index: index + 1 })}
                className="max-h-full max-w-full rounded-lg shadow-2xl object-contain animate-in zoom-in-95 duration-200 select-none"
                onContextMenu={(e) => onImageContextMenu(e, currentSrc)}
              />
              {imgIsFlagged && hideNSFW && (
                <div className="absolute inset-0 flex items-center justify-center z-20 bg-zinc-900/95 rounded-lg">
                  <EyeOff className="size-24 text-zinc-500" />
                </div>
              )}
            </div>
          );
        })()}

        {/* Flagged Overlay for Lightbox */}
        {(() => {
          const currentSrc = images[index];
          if (hideNSFW && flaggedImageUrls?.includes(currentSrc)) {
            return (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                <EyeOff className="size-32 text-white/80 drop-shadow-2xl" />
              </div>
            );
          }
          return null;
        })()}

        {/* Next Button */}
        {images.length > 1 && (
          <button aria-label={t('common.next')}
            className="absolute right-4 top-1/2 -translate-y-1/2 p-3 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition-all z-10"
            onClick={handleNextImage}
          >
            <ChevronRight className="size-10" />
          </button>
        )}
      </div>

      {/* Carousel thumbnails */}
      <div className="h-24 w-full bg-black/40 backdrop-blur-sm border-t border-white/10 flex items-center justify-center gap-2 p-4 overflow-x-auto scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent shrink-0"
        onClick={(e) => e.stopPropagation()}>
        {images.map((img, idx) => (
          <button
            key={idx}
            onClick={() => setIndex(idx)}
            className={`relative h-16 w-16 min-w-[4rem] rounded-md overflow-hidden transition-all duration-200 border-2 ${index === idx ? 'border-white scale-105 opacity-100 ring-2 ring-white/20' : 'border-transparent opacity-50 hover:opacity-80'
              }`}
          >
            {(() => {
              const isVideo = isVideoUrl(img);
              if (isVideo) {
                return <video src={img} className="w-full h-full object-cover" muted />;
              }
              return <img src={img} alt={t('detailPanel.previewAlt', { defaultValue: 'Preview {{index}}', index: idx + 1 })} className="w-full h-full object-cover" />;
            })()}
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}
