/**
 * The first sync after the setup wizard, through the real settings provider, wizard,
 * ModalManager and useSyncOperations. Only the sync service is replaced, so the test sees
 * the sources that a sync would contact.
 */
import { ComponentProps, useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => {
    const t = (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key;
    return { useTranslation: () => ({ t }), initReactI18next: { type: '3rdParty', init: () => {} } };
});
vi.mock('../i18n', () => ({ translateToLanguage: vi.fn() }));
const service = vi.hoisted(() => ({ syncAllSources: vi.fn(), syncWithLiveOptions: vi.fn() }));
vi.mock('../services/syncService', () => service);

import { ModalProvider, useModal } from '../context/ModalContext';
import { SettingsProvider, useSettings } from '../context/SettingsContext';
import { useSyncOperations } from '../hooks/useSyncOperations';
import { createModelSources } from '../services/sync/modelSources';
import type { SyncOptions } from '../services/syncService';
import { ModalManager } from './ModalManager';

const callbacks = {
    setIsSyncing: vi.fn(), setSyncProgress: vi.fn(), setSyncSummary: vi.fn(), addConsoleLog: vi.fn(),
    setModels: vi.fn(), mergeInModels: vi.fn(), setLastMergeStats: vi.fn(), setLastSync: vi.fn(), setPage: vi.fn(),
    setFlaggedModels: vi.fn(), setShowFlaggedModal: vi.fn(), saveSnapshot: vi.fn(async () => true),
};

/** Wired as in AIModelDB: the sync and the dialogs get their settings from the same render. */
function App() {
    const { settings, saveSettings } = useSettings();
    const { setShowOnboarding } = useModal();
    const { syncAll } = useSyncOperations({ models: [], settings, callbacks });
    useEffect(() => { setShowOnboarding(true); }, [setShowOnboarding]);
    const props = {
        models: [], settings, saveSettings, syncAll, theme: 'dark', uiState: {}, validationState: {},
        consoleLogging: { addConsoleLog: vi.fn(), consoleLogs: [] },
    } as unknown as ComponentProps<typeof ModalManager>;
    return <ModalManager {...props} />;
}

beforeEach(() => {
    vi.mocked(localStorage.getItem).mockReturnValue(null);
    service.syncAllSources.mockReset().mockResolvedValue({ complete: [], flagged: [], sourceErrors: [] });
    // Encryption is a round trip to the main process, so a save takes longer than a render.
    vi.stubGlobal('electronAPI', {
        proxyRequest: vi.fn(async () => ({ success: false })),
        encryptString: vi.fn(async (text: string) => { await new Promise(resolve => setTimeout(resolve, 5)); return text; }),
    });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('never contacts a source that was switched off in the wizard', async () => {
    render(<SettingsProvider><ModalProvider><App /></ModalProvider></SettingsProvider>);
    for (const label of [/^CivitasBay/, /^Civitai/]) {
        const box = await screen.findByRole('checkbox', { name: label }, { timeout: 10_000 });
        expect(box).toBeChecked(); // on by default, so a sync with the old settings would fetch it
        fireEvent.click(box);
    }
    for (let i = 0; i < 4; i++) await act(async () => { fireEvent.click(screen.getByText('onboarding.next')); });
    await act(async () => { fireEvent.click(screen.getByText('onboarding.startSyncing')); });
    await waitFor(() => expect(service.syncAllSources).toHaveBeenCalled());

    expect(service.syncAllSources).toHaveBeenCalledTimes(1);
    const options = service.syncAllSources.mock.calls[0][0] as SyncOptions;
    const contacted = createModelSources(() => {}).filter(source => source.isEnabled(options)).map(source => source.id);
    expect(contacted).not.toContain('civitasBay');
    expect(contacted).not.toContain('civitai');
    expect(contacted).toContain('github'); // left on, so the wizard's other choices still sync
}, 20_000);
