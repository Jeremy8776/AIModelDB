/**
 * Model lists and API key editing for the provider cards.
 *
 * A typed key is held in `localApiKeys` and is not saved until it has been
 * used for a successful "list models" call. That call is the key check: on
 * success the key and the model list are saved to settings together.
 *
 * Invariants:
 *  - `fetchModels` never rejects; failures land in `fetchError[providerKey]`.
 *  - Saved model lists (`cachedModels`) are loaded into `fetchedModels`
 *    whenever settings change, so the picker survives a restart.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../../context/SettingsContext';
import { API_PROVIDERS, ModelOption } from './providers';
import { resolveProtocol, buildModelListRequest, extractModels, normalizeModelList } from './modelFetch';

export type ProviderModels = ReturnType<typeof useProviderModels>;

export function useProviderModels() {
  const { t } = useTranslation();
  const { settings, saveSettings } = useSettings();

  const [fetchingModels, setFetchingModels] = useState<Record<string, boolean>>({});
  const [fetchError, setFetchError] = useState<Record<string, string>>({});
  const [fetchedModels, setFetchedModels] = useState<Record<string, ModelOption[]>>({});

  // Local state for API keys (buffered before save)
  const [localApiKeys, setLocalApiKeys] = useState<Record<string, string>>({});

  // Initialize fetched models from settings
  useEffect(() => {
    if (settings.apiConfig) {
      const initialModels: Record<string, ModelOption[]> = {};
      Object.entries(settings.apiConfig).forEach(([key, config]) => {
        if (config.cachedModels) {
          initialModels[key] = config.cachedModels;
        }
      });
      setFetchedModels(prev => ({ ...prev, ...initialModels }));
    }
  }, [settings.apiConfig]);

  const fetchModels = async (providerKey: string, newApiKey?: string) => {
    const config = settings.apiConfig?.[providerKey];
    if (!config) return;

    // Use provided key or stored key
    const apiKeyToUse = newApiKey !== undefined ? newApiKey : config.apiKey;

    // Check key unless protocol allows none
    if (!apiKeyToUse && config.protocol !== 'ollama' && providerKey !== 'ollama') {
      setFetchError(prev => ({ ...prev, [providerKey]: t('settings.apiConfig.errors.apiKeyRequired') }));
      return;
    }

    setFetchingModels(prev => ({ ...prev, [providerKey]: true }));
    setFetchError(prev => ({ ...prev, [providerKey]: '' }));

    try {
      const providerInfo = API_PROVIDERS.find(p => p.key === providerKey);
      const baseUrl = config.baseUrl || providerInfo?.defaultBaseUrl || '';
      const protocol = resolveProtocol(config.protocol, providerKey);
      const request = buildModelListRequest(protocol, baseUrl, apiKeyToUse, config.headers);

      const result = await window.electronAPI?.proxyRequest?.({ url: request.url, method: 'GET', headers: request.headers });
      if (!result?.success) throw new Error(result?.error || t('settings.apiConfig.errors.fetchFailed'));

      const modelList = normalizeModelList(extractModels(protocol, result.data));

      if (modelList.length > 0) {
        setFetchedModels(prev => ({ ...prev, [providerKey]: modelList }));

        // Save to settings for persistence
        saveSettings({
          apiConfig: {
            ...settings.apiConfig,
            [providerKey]: {
              ...config,
              cachedModels: modelList,
              apiKey: apiKeyToUse // Save the key if verification succeeded
            }
          }
        });

        console.log(`[API] Successfully fetched and cached ${modelList.length} models for ${providerKey}`);
      } else {
        throw new Error(t('settings.apiConfig.errors.noModelsFound'));
      }

    } catch (err: any) {
      console.error(`Error fetching models for ${providerKey}:`, err);
      setFetchError(prev => ({ ...prev, [providerKey]: err.message || t('settings.apiConfig.errors.genericFetchError') }));
    } finally {
      setFetchingModels(prev => ({ ...prev, [providerKey]: false }));
    }
  };

  const handleApiKeyChange = (key: string, value: string) => {
    setLocalApiKeys(prev => ({ ...prev, [key]: value }));
    // Clear error when typing
    if (fetchError[key]) setFetchError(prev => ({ ...prev, [key]: '' }));
  };

  const handleSaveApiKey = (key: string) => {
    const val = localApiKeys[key];
    if (val === undefined) return;
    fetchModels(key, val)
      .then(() => {
        // On success, clear local state so input falls back to saved settings
        setLocalApiKeys(prev => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      })
      .catch(() => { }); // Error handled in fetchModels
  };

  return {
    fetchingModels,
    fetchError,
    fetchedModels,
    setFetchedModels,
    localApiKeys,
    fetchModels,
    handleApiKeyChange,
    handleSaveApiKey,
  };
}
