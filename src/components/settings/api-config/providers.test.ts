import { describe, it, expect } from 'vitest';
import { API_PROVIDERS, mergeCustomProviders, hasUsableKey, getAvailableProviders } from './providers';

describe('mergeCustomProviders', () => {
  it('returns only the built-in providers when there is no config', () => {
    expect(mergeCustomProviders(undefined)).toEqual(API_PROVIDERS);
  });

  it('appends custom providers with their saved name and base URL', () => {
    const all = mergeCustomProviders({
      my_llm: { enabled: true, isCustom: true, name: 'My LLM', baseUrl: 'https://llm.example.com/v1' },
      nameless: { enabled: true, isCustom: true },
    });
    expect(all.slice(API_PROVIDERS.length)).toEqual([
      { key: 'my_llm', name: 'My LLM', models: [], showBaseUrl: true, defaultBaseUrl: 'https://llm.example.com/v1' },
      { key: 'nameless', name: 'nameless', models: [], showBaseUrl: true, defaultBaseUrl: '' },
    ]);
  });

  it('never lets a custom entry replace or duplicate a built-in provider', () => {
    const all = mergeCustomProviders({ openai: { enabled: true, isCustom: true, name: 'Fake' } });
    expect(all).toEqual(API_PROVIDERS);
  });
});

describe('hasUsableKey', () => {
  it('needs a non-blank key', () => {
    expect(hasUsableKey({ openai: { enabled: true, apiKey: 'sk-test' } }, 'openai')).toBe(true);
    expect(hasUsableKey({ openai: { enabled: true, apiKey: '   ' } }, 'openai')).toBe(false);
    expect(hasUsableKey({}, 'openai')).toBe(false);
  });

  it('needs no key for the built-in Ollama entry, also without a saved protocol', () => {
    expect(hasUsableKey({ ollama: { enabled: true } }, 'ollama')).toBe(true);
  });

  it('needs no key for the Ollama protocol', () => {
    expect(hasUsableKey({ local: { enabled: true, protocol: 'ollama' } }, 'local')).toBe(true);
  });
});

describe('getAvailableProviders', () => {
  it('keeps providers that are both enabled and callable', () => {
    const available = getAvailableProviders(API_PROVIDERS, {
      openai: { enabled: true, apiKey: 'sk-test' },
      anthropic: { enabled: false, apiKey: 'sk-ant-test' },
      google: { enabled: true },
    });
    expect(available.map(p => p.key)).toEqual(['openai']);
  });
});
