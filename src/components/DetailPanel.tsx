/**
 * Model detail panel: the sticky side panel for the open model.
 *
 * This file owns the panel shell (sticky position, open animation) and the
 * gallery/lightbox selection state. Each card is its own component in
 * `./detail/`. Hooks run before the `!model` early return, so their order is
 * the same whether or not a model is open.
 */
import React, { useEffect, useState, useMemo } from 'react';
import { Model } from '../types';
import { useImageContextMenu } from '../hooks/useImageContextMenu';
import { DetailHeader } from './detail/DetailHeader';
import { LicenseSection } from './detail/LicenseSection';
import { PricingSection } from './detail/PricingSection';
import { MetaSection } from './detail/MetaSection';
import { GallerySection } from './detail/GallerySection';
import { ImageLightbox } from './detail/ImageLightbox';
import { ImageContextMenu } from './detail/ImageContextMenu';
import { useModelDetails } from './detail/useModelDetails';

interface DetailPanelProps {
  model: Model | null;
  onClose: () => void;
  onDelete: (modelId: string) => void;
  triggerElement?: HTMLElement | null;
  onToggleFavorite?: (model: Model) => void;
  onToggleNSFWFlag?: (model: Model) => void;
  onToggleImageNSFW?: (model: Model, imageUrl: string) => void;
  hideNSFW?: boolean;
  className?: string; // Add optional className prop
}

export function DetailPanel({ model, onClose, onDelete, triggerElement, onToggleFavorite, onToggleNSFWFlag, onToggleImageNSFW, hideNSFW = true, className = "" }: DetailPanelProps) {
  const [isAnimating, setIsAnimating] = useState(false);
  const { modelDetails, loadingDetails } = useModelDetails(model);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const { contextMenu, handleImageContextMenu, handleCopyImage, handleSaveImage, closeContextMenu } = useImageContextMenu();

  // Debounce positioning calculations to prevent jankiness
  const [debouncedTriggerElement, setDebouncedTriggerElement] = useState(triggerElement);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTriggerElement(triggerElement);
    }, 50); // Small debounce to smooth out rapid changes

    return () => clearTimeout(timer);
  }, [triggerElement]);

  // Simple sticky positioning - account for header height
  const stickyStyle = useMemo((): React.CSSProperties => {
    if (!debouncedTriggerElement) {
      return {
        height: '100%',
      };
    }

    return {
      position: 'sticky',
      top: '80px', // Account for header height (header is ~60-80px)
      height: 'calc(100vh - 100px)', // Account for header (80px) + small bottom padding (20px)
      maxHeight: 'calc(100vh - 100px)', // Ensure it doesn't exceed available space
    };
  }, [debouncedTriggerElement]);

  // Handle animation state for smoother transitions
  useEffect(() => {
    if (debouncedTriggerElement) {
      setIsAnimating(true);
      const timer = setTimeout(() => setIsAnimating(false), 400); // Match transition duration
      return () => clearTimeout(timer);
    }
  }, [debouncedTriggerElement]);

  if (!model) return null;

  // Prefer fetched detail images; fall back to whatever the canonical record
  // stored in `model.images`, so sources without a details fetcher still show
  // previews. The gallery and the lightbox share this one list.
  const displayImages: string[] = (modelDetails?.images && modelDetails.images.length > 0)
    ? modelDetails.images
    : (model.images && model.images.length > 0 ? model.images : []);

  return (
    <div
      id="model-detail-panel"
      className={`
        h-full flex flex-col rounded-2xl border backdrop-blur-sm
        border-border bg-bg/95
        ${!debouncedTriggerElement ? '' : 'shadow-2xl'} 
        ${debouncedTriggerElement && !isAnimating ? 'shadow-2xl' : ''}
        ${isAnimating ? 'shadow-xl' : ''}
        ${className}
      `}
    >
      <div className="flex-1 overflow-y-auto p-5">
        <DetailHeader
          model={model}
          modelDetails={modelDetails}
          loadingDetails={loadingDetails}
          onClose={onClose}
          onDelete={onDelete}
          onToggleFavorite={onToggleFavorite}
          onToggleNSFWFlag={onToggleNSFWFlag}
        />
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
      </div>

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
          onToggleNSFW={onToggleImageNSFW ? (imageUrl) => {
            onToggleImageNSFW(model, imageUrl);
            closeContextMenu();
          } : undefined}
        />
      )}
    </div>
  );
}
