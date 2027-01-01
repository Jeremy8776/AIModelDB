/** Sends the texts of the tray icon and the crash question to the main process, which has no translations of its own. */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const LABELS = ['open', 'pause', 'resume', 'quit', 'hiddenTitle', 'hiddenBody', 'crashTitle', 'crashBody', 'crashReload'] as const;

export function useTrayLabels() {
    const { t, i18n } = useTranslation();
    const language = i18n?.language;
    useEffect(() => {
        window.electronAPI?.background?.setLabels(Object.fromEntries(LABELS.map(key => [key, t(`tray.${key}`)])));
    }, [t, language]);
}
