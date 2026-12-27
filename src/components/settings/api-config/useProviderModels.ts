/**
 * Model lists and API key editing for the provider cards.
 *
 * Listing the provider's models doubles as the key check. On success the key and the list are
 * saved together; on failure the typed key stays in `keyDrafts` so nothing has to be typed again.
 *
 * Invariants:
 *  - Only saving or removing a key writes `apiKey`. A plain refresh writes the model list alone.
 *  - Replies can arrive late. A reply is dropped when a newer action on the same provider
 *    started, or its address changed, after the request was sent.
 *  - A key never reaches the console or an error text.
 */
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../../context/SettingsContext';
import { patchApiProvider } from '../../../context/settingsStorage';
import { kindFromMessage, kindFromStatus, PROVIDER_ERROR_TEXT, ProviderError, type ProviderErrorKind } from '../../../services/api/providers/provider-error';
import { resolveBaseUrl } from '../../../services/api/providers/request-builder';
import { API_PROVIDERS } from './providers';
import { resolveProtocol, buildModelListRequest, extractModels, normalizeModelList } from './modelFetch';

export type ProviderModels = ReturnType<typeof useProviderModels>;

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> => {
  const next = { ...record };
  delete next[key];
  return next;
};

export function useProviderModels() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();

  const [fetchingModels, setFetchingModels] = useState<Record<string, boolean>>({});
  const [fetchError, setFetchError] = useState<Record<string, string>>({});
  /** Keys as typed, not saved yet. */
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const actions = useRef<Record<string, number>>({});

  /** Starts an action on a provider. The returned check says whether it is still the newest one. */
  const begin = useCallback((key: string) => {
    const id = (actions.current[key] ?? 0) + 1;
    actions.current[key] = id;
    return () => actions.current[key] === id;
  }, []);

  const errorText = (kind: ProviderErrorKind, provider: string) =>
    t(`providerErrors.${kind}`, { defaultValue: PROVIDER_ERROR_TEXT[kind], provider });

  /** Lists the models with `newKey`, or with the saved key. A new key that works is saved. */
  const fetchModels = async (providerKey: string, newKey?: string): Promise<void> => {
    const config = settings.apiConfig?.[providerKey];
    if (!config) return;
    const isNewest = begin(providerKey);
    const name = config.name || API_PROVIDERS.find(p => p.key === providerKey)?.name || providerKey;
    const apiKey = (newKey ?? config.apiKey ?? '').trim();
    const protocol = resolveProtocol(config.protocol, providerKey);

    const fail = (message: string) => setFetchError(prev => ({ ...prev, [providerKey]: message }));
    fail('');
    if (!apiKey && protocol !== 'ollama') {
      fail(t('settings.apiConfig.errors.apiKeyRequired'));
      return;
    }

    setFetchingModels(prev => ({ ...prev, [providerKey]: true }));
    try {
      const request = buildModelListRequest(protocol, resolveBaseUrl(providerKey, config), apiKey, config.headers);
      const result = await window.electronAPI?.proxyRequest?.({ url: request.url, method: 'GET', headers: request.headers });
      if (!isNewest()) return;
      if (!result) {
        fail(t('settings.apiConfig.errors.fetchFailed'));
        return;
      }
      if (!result.success) {
        const kind = result.status ? kindFromStatus(result.status, result.errorBody) : kindFromMessage(result.error ?? '');
        throw new ProviderError(kind, { provider: name });
      }

      const cachedModels = normalizeModelList(extractModels(protocol, result.data ?? {}));
      if (cachedModels.length === 0) {
        fail(t('settings.apiConfig.errors.noModelsFound'));
        return;
      }

      await saveSettings(current => current.apiConfig[providerKey]?.baseUrl === config.baseUrl
        ? patchApiProvider(providerKey, newKey === undefined ? { cachedModels } : { cachedModels, apiKey })(current)
        : {});
      if (newKey !== undefined) {
        // Keep what was typed while the check ran.
        setKeyDrafts(prev => prev[providerKey] === newKey ? without(prev, providerKey) : prev);
      }
    } catch (error) {
      if (!isNewest()) return;
      fail(error instanceof ProviderError ? errorText(error.kind, name) : t('settings.apiConfig.errors.genericFetchError'));
    } finally {
      if (isNewest()) setFetchingModels(prev => ({ ...prev, [providerKey]: false }));
    }
  };

  /** Drops the draft, the error and any running check of a provider. */
  const forget = (key: string) => {
    begin(key);
    setKeyDrafts(prev => without(prev, key));
    setFetchError(prev => without(prev, key));
    setFetchingModels(prev => without(prev, key));
  };

  const editKey = (key: string, value: string) => {
    setKeyDrafts(prev => ({ ...prev, [key]: value }));
    if (fetchError[key]) setFetchError(prev => without(prev, key));
  };

  const storeKey = async (key: string, apiKey: string) => {
    forget(key);
    await saveSettings(patchApiProvider(key, { apiKey }));
  };

  const removeKey = (key: string) => storeKey(key, '');

  const saveKey = async (key: string): Promise<void> => {
    const draft = keyDrafts[key];
    if (draft === undefined) return;
    await (draft.trim() ? fetchModels(key, draft) : removeKey(key));
  };

  const saveKeyUnchecked = async (key: string): Promise<void> => {
    const draft = keyDrafts[key]?.trim();
    if (draft) await storeKey(key, draft);
  };

  return { fetchingModels, fetchError, keyDrafts, fetchModels, editKey, saveKey, saveKeyUnchecked, removeKey, forget };
}
