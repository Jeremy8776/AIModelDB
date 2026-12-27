/**
 * "Clear app data and restart" on the crash screen, with a question first.
 *
 * It asks in place, not in the themed confirmation dialog: that dialog is part of
 * the app that just crashed.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Settings can hold a value the app cannot start with. The main database (IndexedDB) stays. */
function clearAndReload() {
  try {
    localStorage.removeItem('aiModelDB_models');
    localStorage.removeItem('aiModelDB_settings');
  } catch (e) {
    console.error('Failed to clear localStorage:', e);
  }
  window.location.reload();
}

export function ClearAppData() {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="text-xs text-red-400 hover:text-red-300 underline">
        {t('errors.clearDataButton', { defaultValue: 'Clear app data and restart' })}
      </button>
    );
  }

  return (
    <div role="alertdialog" aria-labelledby="clear-app-data" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-start">
      <p id="clear-app-data" className="text-sm text-gray-200">
        {t('errors.clearDataConfirm', {
          defaultValue: 'This deletes your settings, your saved API keys and the backup copy of your models from this computer. It cannot be undone. The main database with your models, MCP servers and skills stays.',
        })}
      </p>
      <div className="mt-3 flex justify-end gap-2" onKeyDown={e => { if (e.key === 'Escape') setAsking(false); }}>
        <button autoFocus type="button" onClick={() => setAsking(false)} className="px-3 py-1.5 text-xs rounded-lg bg-gray-700 hover:bg-gray-600 text-white">
          {t('common.cancel')}
        </button>
        <button type="button" onClick={clearAndReload} className="px-3 py-1.5 text-xs rounded-lg bg-red-600 hover:bg-red-700 text-white">
          {t('errors.clearDataConfirmButton', { defaultValue: 'Delete and restart' })}
        </button>
      </div>
    </div>
  );
}
