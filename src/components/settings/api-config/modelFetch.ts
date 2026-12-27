/**
 * Pure helpers for listing a provider's models: which protocol to speak, what
 * request to send, and how to turn each provider's response into the
 * `{ value, label }` options the model picker uses.
 *
 * The network call itself lives in `useProviderModels`.
 */
import type { ProviderCfg } from '../../../types';
import { buildHeaders } from '../../../services/api/providers/request-builder';
import { ModelOption } from './providers';

/** One entry of a provider's model list. Each protocol fills in some of these. */
interface RawModel {
  id?: string;
  name?: string;
  display_name?: string;
  displayName?: string;
}

/**
 * Protocol for a provider. A saved protocol wins; otherwise the three
 * providers with their own API shape use it and everything else is treated as
 * OpenAI-compatible. 'other' also means OpenAI-compatible, the most common
 * custom format.
 */
export function resolveProtocol(configProtocol: string | undefined, providerKey: string): NonNullable<ProviderCfg['protocol']> {
  const protocol = configProtocol || (['anthropic', 'google', 'ollama'].includes(providerKey) ? providerKey : 'openai');
  return protocol === 'anthropic' || protocol === 'google' || protocol === 'ollama' ? protocol : 'openai';
}

/** URL and headers for the "list models" call of each protocol. The key goes in a header, never in the URL. */
export function buildModelListRequest(
  protocol: NonNullable<ProviderCfg['protocol']>,
  baseUrl: string,
  apiKey: string | undefined,
  extraHeaders?: Record<string, string>,
): { url: string; headers: Record<string, string> } {
  // No trailing slash, so paths append the same way for every provider.
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const headers = buildHeaders(protocol, apiKey || '', extraHeaders);

  if (protocol === 'anthropic') return { url: `${base}/models?limit=100`, headers };
  if (protocol === 'google') return { url: `${base}/models?pageSize=100`, headers };
  if (protocol === 'ollama') return { url: `${base}/api/tags`, headers };
  return { url: `${base}/models`, headers };
}

/** The raw model array inside a provider's response body. */
export function extractModels(protocol: string, data: { data?: unknown; models?: unknown } | unknown[]): RawModel[] {
  const list = (value: unknown): RawModel[] => (Array.isArray(value) ? value : []);
  if (Array.isArray(data)) return list(data);
  if (protocol === 'anthropic') {
    return list(data.data);
  }
  if (protocol === 'google' || protocol === 'ollama') {
    // Ollama: { models: [ { name: 'llama2', ... } ] }
    return list(data.models);
  }
  // Cohere and some proxies answer { models: [...] }.
  return Array.isArray(data.data) ? list(data.data) : list(data.models);
}

/**
 * Model options from raw entries: ids cleaned (Google's "models/" prefix
 * removed), entries without an id dropped, duplicates removed (last one
 * wins), sorted by label.
 */
export function normalizeModelList(allModels: RawModel[]): ModelOption[] {
  let modelList: ModelOption[] = allModels.map(m => {
    // Anthropic: id, display_name
    // Google: name (models/...), display_name
    // OpenAI: id
    // Ollama: name
    const id = (m.id || m.name || '').replace(/^models\//, '');

    return {
      value: id,
      label: m.display_name || m.displayName || id // Fallback to ID if no name
    };
  });

  modelList = modelList.filter(m => m.value);
  modelList = Array.from(new Map(modelList.map(item => [item.value, item])).values());
  modelList.sort((a, b) => a.label.localeCompare(b.label));
  return modelList;
}
