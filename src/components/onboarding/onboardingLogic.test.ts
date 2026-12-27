import { describe, it, expect } from 'vitest';
import { defaultSettings, LATEST_CONFIG_VERSION, type Settings } from '../../context/settingsDefaults';
import { mergeSettings } from '../../context/settingsStorage';
import { buildWizardChanges, choicesFromSettings, sortOnboardingSources, startingChoices, type WizardChoices } from './onboardingLogic';

describe('sortOnboardingSources', () => {
    const sources = [
        { key: 'planned', label: 'Alpha', isSelectable: false },
        { key: 'off', label: 'Beta', isSelectable: true },
        { key: 'on-z', label: 'Zeta', isSelectable: true },
        { key: 'on-g', label: 'Gamma', isSelectable: true },
    ];
    const enabled = new Set(['on-z', 'on-g']);

    it('puts enabled sources first, then other selectable ones, then planned ones', () => {
        const sorted = sortOnboardingSources(sources, (s) => enabled.has(s.key));
        expect(sorted.map((s) => s.key)).toEqual(['on-g', 'on-z', 'off', 'planned']);
    });

    it('does not change the input array', () => {
        const copy = [...sources];
        sortOnboardingSources(sources, () => false);
        expect(sources).toEqual(copy);
    });
});

/** The settings after the wizard, when the user made these choices. */
function finish(settings: Settings, over: Partial<WizardChoices> = {}, current = settings): Settings {
    const choices = { ...choicesFromSettings(settings), ...over };
    return mergeSettings(current, buildWizardChanges(choicesFromSettings(settings), choices)(current));
}

describe('buildWizardChanges', () => {
    const settings: Settings = {
        ...defaultSettings,
        dataSources: { ...defaultSettings.dataSources, civitai: false, openrouter: false, localDiscovery: false },
        apiConfig: {
            ...defaultSettings.apiConfig,
            openai: { enabled: false, model: 'gpt-6-luna', apiKey: 'old' },
            ollama: { enabled: true, protocol: 'ollama', baseUrl: 'http://192.168.1.20:11434', model: 'qwen3' },
        },
    };

    it('changes only the config version when nothing was changed', () => {
        expect(finish(settings)).toEqual({ ...settings, configVersion: LATEST_CONFIG_VERSION });
    });

    it('keeps an Ollama on another machine, and its model', () => {
        expect(finish(settings, { ollamaEnabled: false }).apiConfig.ollama)
            .toEqual({ enabled: false, protocol: 'ollama', baseUrl: 'http://192.168.1.20:11434', model: 'qwen3' });
    });

    it('switches a provider on for a new key only, and keeps its other fields', () => {
        const after = finish(settings, { llmApiKeys: { openai: 'old', google: ' new ' } });
        expect(after.apiConfig.openai).toEqual({ enabled: false, model: 'gpt-6-luna', apiKey: 'old' });
        expect(after.apiConfig.google).toMatchObject({ enabled: true, apiKey: 'new', model: defaultSettings.apiConfig.google.model });
        expect(finish(settings, { llmApiKeys: { openai: '' } }).apiConfig.openai).toMatchObject({ enabled: false, apiKey: '' });
    });

    it('does not undo a change made elsewhere while the wizard was open', () => {
        const current = mergeSettings(settings, { gitHubToken: 'late', dataSources: { huggingface: false, localDiscovery: false } });
        const after = finish(settings, { dataSources: { ...choicesFromSettings(settings).dataSources, civitai: true } }, current);
        expect(after.gitHubToken).toBe('late');
        expect(after.dataSources).toMatchObject({ huggingface: false, civitai: true, openrouter: false });
    });
});

describe('startingChoices', () => {
    it('suggests Ollama until a setup was finished or skipped, and never switches paid discovery on', () => {
        expect(startingChoices(defaultSettings)).toMatchObject({ ollamaEnabled: true, aiDiscoveryEnabled: false });
        expect(startingChoices({ ...defaultSettings, configVersion: LATEST_CONFIG_VERSION }).ollamaEnabled).toBe(false);
    });
});
