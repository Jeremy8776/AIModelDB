/**
 * The built-in LLM providers shown in Settings, and the pure rules for
 * combining them with the user's custom providers.
 *
 * Invariant: a custom provider never replaces a built-in one with the same key.
 */
import { ApiDir } from '../../../types';
import { API_PROVIDERS as CATALOG } from '../../../constants/apiProviders';
import { isUsableProvider } from '../../../services/api/providers/provider-selection';

export { DEFAULT_OLLAMA_URL } from '../../../constants/apiProviders';

export interface ModelOption {
  value: string;
  label: string;
}

export interface ApiProviderInfo {
  key: string;
  name: string;
  /** Fallback model list, used until a live list has been fetched. */
  models: ModelOption[];
  showBaseUrl: boolean;
  defaultBaseUrl: string;
  /** Runs on this machine (Ollama): no API key needed. */
  isLocal?: boolean;
}

export const API_PROVIDERS: ApiProviderInfo[] = CATALOG;

/** Built-in providers followed by the custom ones saved in settings. */
export function mergeCustomProviders(apiConfig: ApiDir | undefined): ApiProviderInfo[] {
  const allProviders = [...API_PROVIDERS];
  if (apiConfig) {
    Object.entries(apiConfig).forEach(([key, config]) => {
      if (config.isCustom && !API_PROVIDERS.find(p => p.key === key)) {
        allProviders.push({
          key,
          name: config.name || key,
          models: [],
          showBaseUrl: true,
          defaultBaseUrl: config.baseUrl || ''
        });
      }
    });
  }
  return allProviders;
}

/** True when the provider can be called: it has a key, or runs on Ollama (no key needed). */
export function hasUsableKey(apiConfig: ApiDir | undefined, providerKey: string): boolean {
  const config = apiConfig?.[providerKey];
  return !!config && isUsableProvider(providerKey, { ...config, enabled: true });
}

/** Providers that are enabled and callable: the choices for "preferred provider". */
export function getAvailableProviders(allProviders: ApiProviderInfo[], apiConfig: ApiDir | undefined): ApiProviderInfo[] {
  return allProviders.filter(provider => isUsableProvider(provider.key, apiConfig?.[provider.key]));
}
