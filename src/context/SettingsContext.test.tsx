import { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n', () => ({ translateToLanguage: vi.fn() }));
import { SettingsProvider, useSettings } from './SettingsContext';
import { patchApiProvider, SETTINGS_KEY } from './settingsStorage';

const store = new Map<string, string>();
const saved = () => JSON.parse(store.get(SETTINGS_KEY) ?? '{}');
// Encrypted text as the real keystore gives it: hex, and longer than any key.
const encrypt = (text: string) => Array.from(text.padEnd(40, '~'), c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
const decrypt = (hex: string) => hex.replace(/../g, pair => String.fromCharCode(parseInt(pair, 16))).replace(/~+$/, '');

const custom = { enabled: true, isCustom: true, name: 'My server', protocol: 'openai', baseUrl: 'https://llm.example.com/v1' };

async function mount(stored?: object) {
  if (stored) store.set(SETTINGS_KEY, JSON.stringify(stored));
  const hook = renderHook(() => useSettings(), { wrapper: ({ children }: { children: ReactNode }) => <SettingsProvider>{children}</SettingsProvider> });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  return hook.result;
}

beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { store.set(key, value); });
  vi.mocked(localStorage.removeItem).mockImplementation(key => { store.delete(key); });
  vi.stubGlobal('electronAPI', { encryptString: vi.fn(async (t: string) => encrypt(t)), decryptString: vi.fn(async (h: string) => decrypt(h)) });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('SettingsContext', () => {
  it('removes a custom provider and its key from storage, old plain-text copies included', async () => {
    const result = await mount({ preferredModelProvider: 'mine', apiConfig: { mine: { ...custom, apiKey: encrypt('secret-1') }, openai: { enabled: true, apiKey: encrypt('secret-2') } } });
    store.set('aiModelDB_apiConfig', JSON.stringify({ mine: { apiKey: 'secret-1' } }));
    expect(result.current.settings.apiConfig.mine.apiKey).toBe('secret-1');

    await act(async () => { expect(await result.current.removeApiProvider('mine')).toBe(true); });

    expect(result.current.settings.apiConfig.mine).toBeUndefined();
    expect(result.current.settings.preferredModelProvider).toBeNull();
    expect(saved().apiConfig.mine).toBeUndefined();
    expect(JSON.stringify([...store.values()])).not.toContain(encrypt('secret-1'));
    expect(store.has('aiModelDB_apiConfig')).toBe(false);
    expect(decrypt(saved().apiConfig.openai.apiKey)).toBe('secret-2');
  });

  it('clears a key', async () => {
    const result = await mount({ gitHubToken: encrypt('token-1'), apiConfig: { openai: { enabled: true, apiKey: encrypt('secret-2') } } });
    await act(async () => {
      await result.current.saveSettings(patchApiProvider('openai', { apiKey: '' }));
      await result.current.saveSettings({ gitHubToken: '' });
    });
    expect(saved().apiConfig.openai).toMatchObject({ enabled: true, apiKey: '' });
    expect(saved().gitHubToken).toBe('');
  });

  it('applies an update function to the settings as they are then, and never brings a removed provider back', async () => {
    const result = await mount({ apiConfig: { mine: custom, openai: { enabled: false } } });
    const { saveSettings, removeApiProvider } = result.current; // as a slow network reply would hold them
    await act(async () => {
      await saveSettings(patchApiProvider('openai', { enabled: true }));
      await saveSettings(patchApiProvider('openai', { cachedModels: [{ value: 'm', label: 'm' }] }));
      await removeApiProvider('mine');
      await saveSettings(patchApiProvider('mine', { apiKey: 'late' }));
    });
    expect(result.current.settings.apiConfig.openai).toMatchObject({ enabled: true, cachedModels: [{ value: 'm', label: 'm' }] });
    expect(result.current.settings.apiConfig.mine).toBeUndefined();
  });

  it('loads settings of an older version: the dead discovery switch does not turn paid discovery on', async () => {
    const result = await mount({ dataSources: { apiDiscovery: true, huggingface: false }, autoExpandSections: true, currency: 'GBP' });
    expect(result.current.settings).toMatchObject({ currency: 'GBP', aiDiscoveryEnabled: false, aiSafetyCheck: false, configVersion: 1 });
    expect(result.current.settings.dataSources).toMatchObject({ huggingface: false, github: true, localDiscovery: true });
    expect(result.current.settings.dataSources).not.toHaveProperty('apiDiscovery');
  });

  it('never shows encrypted text as a key, and keeps the other settings when the keystore fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => { });
    let fail!: (error: Error) => void;
    vi.stubGlobal('electronAPI', { encryptString: async (t: string) => encrypt(t), decryptString: () => new Promise((_, reject) => { fail = reject; }) });
    const result = await mount({ currency: 'EUR', gitHubToken: encrypt('token-1') });
    expect(result.current.settings).toMatchObject({ currency: 'EUR', gitHubToken: '' });
    await act(async () => { fail(new Error('locked')); });
    await act(async () => { await result.current.saveSettings({ showImportToast: false }); });
    expect(saved()).toMatchObject({ currency: 'EUR', showImportToast: false });
  });

  it('says when a change could not be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => { });
    const result = await mount();
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await act(async () => { expect(await result.current.saveSettings({ currency: 'GBP' })).toBe(false); });
    await waitFor(() => expect(result.current.settings.currency).toBe('GBP'));
  });
});
