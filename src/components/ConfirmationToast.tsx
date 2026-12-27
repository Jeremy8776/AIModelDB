/**
 * The app's themed confirmation dialog. Open it with `showConfirmation`
 * (utils/confirmation), not by rendering this component.
 *
 * Cancel comes first in the DOM, so it gets the focus when the dialog opens: a
 * stray Enter or Space never deletes anything. Escape always cancels.
 */
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, X } from 'lucide-react';
import ThemeContext from '../context/ThemeContext';
import { useDialog } from '../hooks/useDialog';
import type { ConfirmationRequest } from '../utils/confirmation';

interface ConfirmationToastProps extends ConfirmationRequest {
  isOpen: boolean;
  onCancel: () => void;
}

export function ConfirmationToast({
  isOpen,
  title,
  message,
  type = 'confirm',
  confirmText,
  cancelText,
  onConfirm,
  onCancel,
  alternative
}: ConfirmationToastProps) {
  const { t } = useTranslation();
  const dialogProps = useDialog(title, onCancel);
  const { theme } = useContext(ThemeContext);

  if (!isOpen) return null;

  const asksFirst = type === 'confirm' || type === 'danger';

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <Check className="h-5 w-5 text-green-500" />;
      case 'error':
        return <X className="h-5 w-5 text-red-500" />;
      case 'danger':
        return <AlertTriangle className="h-5 w-5 text-red-500" />;
      default:
        return <AlertTriangle className="h-5 w-5 text-violet-500" />;
    }
  };

  const getConfirmButtonStyle = () => {
    switch (type) {
      case 'error':
      case 'danger':
        return 'bg-red-600 hover:bg-red-700 text-white';
      case 'success':
        return 'bg-green-600 hover:bg-green-700 text-white';
      default:
        return 'bg-accent hover:bg-accent-dark text-white';
    }
  };

  return (
    <>
      {/* Above every other dialog (the highest is z-[60]): this one gets Escape and the focus. */}
      <div
        className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[65]"
        onClick={onCancel}
      />

      <div {...dialogProps} className={`fixed top-20 left-1/2 transform -translate-x-1/2 z-[70] rounded-xl border px-4 py-3 shadow-lg max-w-md w-full mx-4 ${theme === 'dark' ? 'border-zinc-800 bg-black text-zinc-100' : 'border-zinc-200 bg-white text-zinc-900'}`}>
        <div className="flex items-start gap-3">
          {getIcon()}
          <div className="flex-1 min-w-0">
            <div className="font-medium text-sm">{title}</div>
            {message && (
              <div className="text-xs opacity-80 mt-1">{message}</div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3 justify-end">
          {asksFirst && (
            <button
              type="button"
              onClick={onCancel}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${theme === 'dark' ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-zinc-100 text-zinc-600'}`}
            >
              {cancelText || t('common.cancel')}
            </button>
          )}
          {alternative && (
            <button
              type="button"
              onClick={alternative.onConfirm}
              className="px-3 py-1.5 text-xs rounded-lg border border-border bg-bg-input text-text transition-colors hover:border-accent"
            >
              {alternative.text}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${getConfirmButtonStyle()}`}
          >
            {confirmText || t('common.confirm')}
          </button>
        </div>
      </div>
    </>
  );
}
