/** Applies the settings that change how the dashboard behaves: the page size and the import message. */
import { useCallback, useEffect } from 'react';
import { useSettings } from '../context/SettingsContext';
import type { ImportToastData } from './useModalState';

/**
 * Sets the page size when the app starts and when the setting changes. The control in the
 * toolbar changes it for this session only. The setting uses 0 for "show all", the list null.
 */
export function usePageSizeSetting(setPageSize: (size: number | null) => void): void {
    const { settings: { defaultPageSize } } = useSettings();
    useEffect(() => {
        setPageSize(defaultPageSize || null);
    }, [defaultPageSize, setPageSize]);
}

/** The setter for the import message, or one that ignores it when the user switched it off. A sync always shows its result. */
export function useImportToastSetting(
    setImportToast: (toast: ImportToastData | null) => void,
): (toast: ImportToastData | null) => void {
    const { settings: { showImportToast } } = useSettings();
    return useCallback(toast => {
        if (toast && toast.scope !== 'sync' && showImportToast === false) return;
        setImportToast(toast);
    }, [setImportToast, showImportToast]);
}
