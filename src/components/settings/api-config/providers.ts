/**
 * The built-in LLM providers shown in Settings, and the pure rules for
 * combining them with the user's custom providers.
 *
 * Invariant: a custom provider never replaces a built-in one with the same key.
 */
import { ApiDir } from '../../../types';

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

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

export const API_PROVIDERS: ApiProviderInfo[] = [
    {
      key: 'ollama',
      name: 'Ollama (Local)',
      models: [],
      showBaseUrl: true,
      defaultBaseUrl: DEFAULT_OLLAMA_URL,
      isLocal: true
    },
    {
      key: 'anthropic',
      name: 'Anthropic',
      models: [
        { value: 'claude-3-5-sonnet-20240620', label: 'Claude 3.5 Sonnet' },
        { value: 'claude-3-opus-20240229', label: 'Claude 3 Opus' },
        { value: 'claude-3-sonnet-20240229', label: 'Claude 3 Sonnet' },
        { value: 'claude-3-haiku-20240307', label: 'Claude 3 Haiku' },
      ],
      showBaseUrl: false,
      defaultBaseUrl: 'https://api.anthropic.com/v1'
    },
    {
      key: 'openai',
      name: 'OpenAI',
      models: [
        { value: 'gpt-4o', label: 'GPT-4o (Multimodal)' },
        { value: 'gpt-4o-mini', label: 'GPT-4o Mini' },
        { value: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
        { value: 'gpt-4', label: 'GPT-4' },
      ],
      showBaseUrl: true,
      defaultBaseUrl: 'https://api.openai.com/v1'
    },
    {
      key: 'google',
      name: 'Google',
      models: [
        { value: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
        { value: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
        { value: 'gemini-1.0-pro', label: 'Gemini 1.0 Pro' },
      ],
      showBaseUrl: false,
      defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta'
    },
    {
      key: 'deepseek',
      name: 'DeepSeek',
      models: [
        { value: 'deepseek-chat', label: 'DeepSeek Chat' },
        { value: 'deepseek-coder', label: 'DeepSeek Coder' },
      ],
      showBaseUrl: true,
      defaultBaseUrl: 'https://api.deepseek.com/v1'
    },
    {
      key: 'perplexity',
      name: 'Perplexity',
      models: [
        { value: 'sonar-pro', label: 'Sonar Pro' },
        { value: 'sonar', label: 'Sonar' },
        { value: 'sonar-reasoning-pro', label: 'Sonar Reasoning Pro' },
        { value: 'sonar-deep-research', label: 'Sonar Deep Research' },
      ],
      showBaseUrl: true,
      defaultBaseUrl: 'https://api.perplexity.ai'
    },
    {
      key: 'openrouter',
      name: 'OpenRouter',
      models: [
        { value: 'openai/gpt-4o', label: 'OpenAI GPT-4o' },
        { value: 'anthropic/claude-3.5-sonnet', label: 'Anthropic Claude 3.5 Sonnet' },
        { value: 'meta-llama/llama-3-70b-instruct', label: 'Meta Llama 3 70B' },
      ],
      showBaseUrl: true,
      defaultBaseUrl: 'https://openrouter.ai/api/v1'
    },
    {
      key: 'cohere',
      name: 'Cohere',
      models: [
        { value: 'command-r-plus', label: 'Command R+' },
        { value: 'command-r', label: 'Command R' },
        { value: 'command', label: 'Command' },
      ],
      showBaseUrl: false, // Cohere has specific endpoints but usually fixed
      defaultBaseUrl: 'https://api.cohere.com/v1'
    }
  ];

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

/** True when the provider can be called: it has a key, or uses the Ollama protocol (no key needed). */
export function hasUsableKey(apiConfig: ApiDir | undefined, providerKey: string): boolean {
  const config = apiConfig?.[providerKey];
  if (config?.protocol === 'ollama') return true;
  return !!(config?.apiKey && config.apiKey.trim() !== '');
}

/** Providers that are enabled and callable: the choices for "preferred provider". */
export function getAvailableProviders(allProviders: ApiProviderInfo[], apiConfig: ApiDir | undefined): ApiProviderInfo[] {
  return allProviders.filter(provider => apiConfig?.[provider.key]?.enabled && hasUsableKey(apiConfig, provider.key));
}
