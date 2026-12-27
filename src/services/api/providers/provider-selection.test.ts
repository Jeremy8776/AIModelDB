import { describe, expect, it } from 'vitest';
import { selectProvider, usableProviderKeys } from './provider-selection';

const on = { enabled: true, apiKey: 'k' };

describe('provider selection', () => {
    it('accepts Ollama without a key, so an Ollama-only user can validate', () => {
        expect(selectProvider({ openai: { enabled: false }, ollama: { enabled: true } })?.key).toBe('ollama');
    });

    it('ignores providers that are off, have no key, or are not a language model', () => {
        expect(usableProviderKeys({ openai: { enabled: true, apiKey: ' ' }, google: { ...on, enabled: false }, artificialanalysis: on })).toEqual([]);
        expect(selectProvider(undefined)).toBeNull();
    });

    it('prefers web search, then the choice of the user, and still finds custom providers', () => {
        expect(selectProvider({ openai: on, perplexity: on }, 'openai')).toMatchObject({ key: 'perplexity', webSearch: true });
        expect(selectProvider({ anthropic: on, openai: on }, 'openai')).toMatchObject({ key: 'openai', webSearch: false });
        expect(selectProvider({ mine: { ...on, isCustom: true } })?.key).toBe('mine');
    });
});
