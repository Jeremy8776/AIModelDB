/**
 * Right-click menu for a gallery or lightbox image: copy, save, and (when the
 * caller allows it) flag as NSFW. Rendered in a portal at the pointer position.
 * State lives in `useImageContextMenu`; this component only draws the menu.
 */
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { EyeOff, Download, Copy } from 'lucide-react';
import { ContextMenuState } from '../../hooks/useImageContextMenu';

interface ImageContextMenuProps {
  contextMenu: ContextMenuState;
  isFlagged?: boolean;
  onCopy: (imageUrl: string) => void;
  onSave: (imageUrl: string) => void;
  /** Omit to hide the NSFW entry. The caller also closes the menu. */
  onToggleNSFW?: (imageUrl: string) => void;
}

export function ImageContextMenu({ contextMenu, isFlagged, onCopy, onSave, onToggleNSFW }: ImageContextMenuProps) {
  const { t } = useTranslation();
  const isVideo = contextMenu.imageUrl.endsWith('.mp4') || contextMenu.imageUrl.endsWith('.webm');
  return createPortal(
    <div
      className="fixed z-[9999] min-w-[160px] overflow-hidden rounded-lg border bg-white p-1 text-sm shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
      style={{ top: contextMenu.y, left: contextMenu.x }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => onCopy(contextMenu.imageUrl)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <Copy className="size-4 opacity-70" />
        <span>{isVideo ? t('detailPanel.imageMenu.copyVideoUrl') : t('detailPanel.imageMenu.copyImage')}</span>
      </button>
      <button
        onClick={() => onSave(contextMenu.imageUrl)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <Download className="size-4 opacity-70" />
        <span>{isVideo ? t('detailPanel.imageMenu.saveVideo') : t('detailPanel.imageMenu.saveImage')}</span>
      </button>
      {onToggleNSFW && (
        <>
          <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />
          <button
            onClick={() => {
              onToggleNSFW(contextMenu.imageUrl);
            }}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-zinc-100 dark:hover:bg-zinc-800 ${isFlagged ? 'text-red-500' : ''
              }`}
          >
            <EyeOff className="size-4 opacity-70" />
            <span>{isFlagged ? t('detailPanel.imageMenu.unflagNSFW') : t('detailPanel.imageMenu.flagNSFW')}</span>
          </button>
        </>
      )}
    </div>,
    document.body
  );
}
