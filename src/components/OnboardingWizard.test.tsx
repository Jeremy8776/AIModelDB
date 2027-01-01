/** The setup wizard: what is saved, when, and what Escape and Skip do. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => {
    const t = (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key;
    return { useTranslation: () => ({ t }) };
});
import { LATEST_CONFIG_VERSION, useSettings, type Settings } from '../context/SettingsContext';
import { defaultSettings } from '../context/settingsDefaults';
import { settingsWrapper } from '../hooks/settings.test-utils';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../utils/confirmation';
import { OnboardingWizard } from './OnboardingWizard';

const asked = vi.fn();
beforeEach(() => {
    asked.mockReset();
    window.addEventListener(SHOW_CONFIRMATION_EVENT, asked);
    vi.stubGlobal('electronAPI', { proxyRequest: vi.fn(async () => ({ success: true, data: { models: [{ name: 'llama3' }] } })) });
});
afterEach(() => {
    window.removeEventListener(SHOW_CONFIRMATION_EVENT, asked);
    vi.unstubAllGlobals();
});

function mount(settings: Partial<Settings> = {}, isOpen = true) {
    const { Wrapper, live } = settingsWrapper({ ...defaultSettings, ...settings });
    const onClose = vi.fn();
    /** Receives the settings the parent rendered with, as the first sync does. */
    const onComplete = vi.fn();
    let save!: ReturnType<typeof useSettings>['saveSettings'];
    function Parent({ open }: { open: boolean }) {
        const context = useSettings();
        save = context.saveSettings;
        return <OnboardingWizard isOpen={open} onClose={onClose} onComplete={() => onComplete(context.settings)} />;
    }
    const view = render(<Parent open={isOpen} />, { wrapper: Wrapper });
    return { live, onClose, onComplete, open: () => view.rerender(<Parent open />), save: (change: Partial<Settings>) => act(async () => { await save(change); }) };
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getByText(name)); });
const escape = () => act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });

describe('OnboardingWizard', () => {
    it('starts from the settings at the moment it opens', async () => {
        const wizard = mount({}, false);
        await wizard.save({ dataSources: { ...defaultSettings.dataSources, huggingface: false } });
        wizard.open();
        expect(screen.getByRole('checkbox', { name: /^Hugging Face/ })).not.toBeChecked();
    });

    it('saves the changes, then starts the first sync with them', async () => {
        const { live, onComplete } = mount({ gitHubToken: 'token' });
        await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Hugging Face/ })); });
        for (let i = 0; i < 3; i++) await press('onboarding.next');
        await press('Translate Chinese, Japanese and Korean texts into English?');
        await press('onboarding.next');
        await press('onboarding.startSyncing');
        expect(live.current).toMatchObject({ configVersion: LATEST_CONFIG_VERSION, gitHubToken: 'token', translateWithGoogle: true, aiDiscoveryEnabled: false });
        expect(live.current.dataSources).toMatchObject({ huggingface: false, kaggle: true });
        expect(live.current.apiConfig.ollama).toMatchObject({ enabled: true, model: 'llama3' });
        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(onComplete.mock.calls[0][0].dataSources.huggingface).toBe(false);
    });

    it('remembers Skip and changes nothing else', async () => {
        const { live, onClose } = mount();
        await press('onboarding.next'); // the Ollama check fills in a model by itself
        await escape();
        expect(asked).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(live.current).toEqual({ ...defaultSettings, configVersion: LATEST_CONFIG_VERSION });
    });

    it('asks before Escape throws away what the user entered', async () => {
        const { live, onClose } = mount();
        await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Hugging Face/ })); });
        await escape();
        expect(onClose).not.toHaveBeenCalled();
        const request = (asked.mock.calls[0][0] as CustomEvent<ConfirmationRequest>).detail;
        await act(async () => { request.onConfirm(); });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(live.current).toMatchObject({ configVersion: LATEST_CONFIG_VERSION, dataSources: { huggingface: true } });
    });
});
