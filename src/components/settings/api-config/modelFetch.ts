/**
 * Pure helpers for listing a provider's models: which protocol to speak, what
 * request to send, and how to turn each provider's response into the
 * `{ value, label }` options the model picker uses.
 *
 * The network call itself lives in `useProviderModels`.
 */
import { ModelOption } from './providers';

/**
 * Protocol for a provider. A saved protocol wins; otherwise the three
 * providers with their own API shape use it and everything else is treated as
 * OpenAI-compatible. 'other' also means OpenAI-compatible, the most common
 * custom format.
 */
export function resolveProtocol(configProtocol: string | undefined, providerKey: string): string {
  const protocol = configProtocol || (['anthropic', 'google', 'ollama'].includes(providerKey) ? providerKey : 'openai');
  return protocol === 'other' ? 'openai' : protocol;
}

/** URL and headers for the "list models" call of each protocol. */
export function buildModelListRequest(
  protocol: string,
  baseUrl: string,
  apiKey: string | undefined,
  extraHeaders?: Record<string, string>,
): { url: string; headers: Record<string, string> } {
  // No trailing slash, so paths append the same way for every provider.
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {})
  };

  if (protocol === 'anthropic') {
    headers['x-api-key'] = apiKey || '';
    headers['anthropic-version'] = '2023-06-01';
    const params = new URLSearchParams();
    params.append('limit', '100');
    return { url: `${base}/models?${params.toString()}`, headers };
  }

  if (protocol === 'google') {
    // Google takes the key as a query parameter, not a header.
    const params = new URLSearchParams();
    if (apiKey) params.append('key', apiKey);
    params.append('pageSize', '100');
    return { url: `${base}/models?${params.toString()}`, headers };
  }

  if (protocol === 'ollama') {
    return { url: `${base}/api/tags`, headers };
  }

  // OpenAI compatible (default)
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
  return { url: `${base}/models`, headers };
}

/** The raw model array inside a provider's response body. */
export function extractModels(protocol: string, data: any): any[] {
  if (protocol === 'anthropic') {
    return data.data ? data.data : [];
  }
  if (protocol === 'google' || protocol === 'ollama') {
    // Ollama: { models: [ { name: 'llama2', ... } ] }
    return data.models ? data.models : [];
  }
  if (Array.isArray(data)) return data;
  if (data.data && Array.isArray(data.data)) return data.data;
  // Fallback for some proxies that might return { models: [...] }
  console.warn('Unexpected response format:', data);
  return data.models || [];
}

/**
 * Model options from raw entries: ids cleaned (Google's "models/" prefix
 * removed), entries without an id dropped, duplicates removed (last one
 * wins), sorted by label.
 */
export function normalizeModelList(allModels: any[]): ModelOption[] {
  let modelList: ModelOption[] = allModels.map(m => {
    // Anthropic: id, display_name
    // Google: name (models/...), display_name
    // OpenAI: id
    // Ollama: name
    let id = m.id || m.name;
    if (id && id.startsWith('models/')) id = id.replace('models/', '');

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
