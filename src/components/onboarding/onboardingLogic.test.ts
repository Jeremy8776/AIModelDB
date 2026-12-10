import { describe, it, expect } from 'vitest';
import { sortOnboardingSources, buildOnboardingApiConfig } from './onboardingLogic';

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

describe('buildOnboardingApiConfig', () => {
    it('always writes the local Ollama entry', () => {
        const config = buildOnboardingApiConfig(undefined, { enableOllama: false, ollamaModel: '', llmApiKeys: {} });
        expect(config.ollama).toMatchObject({
            enabled: false,
            baseUrl: 'http://127.0.0.1:11434',
            protocol: 'ollama',
            model: '',
        });
    });

    it('enables a provider with a key and keeps its other fields', () => {
        const existing = { openai: { enabled: false, model: 'gpt-4o', apiKey: 'old' } };
        const config = buildOnboardingApiConfig(existing, {
            enableOllama: true,
            ollamaModel: 'llama3',
            llmApiKeys: { openai: 'new', google: '' },
        });
        expect(config.openai).toEqual({ enabled: true, model: 'gpt-4o', apiKey: 'new' });
        expect(config.google).toBeUndefined();
        expect(config.ollama.model).toBe('llama3');
        expect(existing.openai.apiKey).toBe('old');
    });
});
