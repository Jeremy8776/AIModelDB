import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSettings, type Settings } from '../context/SettingsContext';
import { settingsWrapper } from './settings.test-utils';
import { useImportToastSetting, usePageSizeSetting } from './useDisplaySettings';

const toast = { found: 3, added: 2, updated: 1, flagged: 0 };

function mount(settings: Partial<Settings>) {
    const setPageSize = vi.fn();
    const setImportToast = vi.fn();
    const { result } = renderHook(() => {
        usePageSizeSetting(setPageSize);
        return { show: useImportToastSetting(setImportToast), ...useSettings() };
    }, { wrapper: settingsWrapper(settings).Wrapper });
    return { result, setPageSize, setImportToast };
}

describe('display settings', () => {
    it('applies the saved page size at start and after a change, with 0 as "show all"', async () => {
        const { result, setPageSize } = mount({ defaultPageSize: 100 });
        expect(setPageSize.mock.calls).toEqual([[100]]);
        await act(async () => { await result.current.saveSettings({ defaultPageSize: 0 }); });
        expect(setPageSize).toHaveBeenLastCalledWith(null);
    });

    it('hides import messages when the user switched them off, but not the result of a sync', () => {
        const off = mount({ showImportToast: false });
        off.result.current.show(toast);
        off.result.current.show({ ...toast, scope: 'import' });
        expect(off.setImportToast).not.toHaveBeenCalled();
        off.result.current.show({ ...toast, scope: 'sync' });
        off.result.current.show(null);
        expect(off.setImportToast).toHaveBeenCalledTimes(2);

        const on = mount({ showImportToast: true });
        on.result.current.show(toast);
        expect(on.setImportToast).toHaveBeenCalledWith(toast);
    });
});
