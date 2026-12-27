import { ApiDir, ProviderKey } from "../../types";
import { API_PROVIDERS, getProviderDefinition } from "../../constants/apiProviders";

// Environment flags
export const forceProd = (import.meta.env.VITE_FORCE_PROD === 'true' || import.meta.env.VITE_FORCE_PROD === '1');
// Allow forcing proxy mode in prod via env
export const forceProxy = (import.meta.env.VITE_USE_PROXY === 'true' || import.meta.env.VITE_USE_PROXY === '1');
export const useProxy = (import.meta.env.DEV && !forceProd) || forceProxy;

/**
 * Helper function to determine URL based on environment
 * @param devPath - Path to use in development/proxy mode
 * @param prodUrl - URL to use in production mode
 * @returns The appropriate URL based on current environment
 */
export function proxyUrl(devPath: string, prodUrl: string): string {
    return useProxy ? devPath : prodUrl;
}

const builtIn = (key: ProviderKey) => {
    const provider = getProviderDefinition(key);
    return { enabled: false, baseUrl: provider?.defaultBaseUrl, model: provider?.defaultModel };
};

// Default API directory configuration
export const DEFAULT_API_DIR: ApiDir = {
    openai: { ...builtIn('openai'), apiKey: "" },
    anthropic: { ...builtIn('anthropic'), apiKey: "" },
    deepseek: { ...builtIn('deepseek'), apiKey: "" },
    perplexity: { ...builtIn('perplexity'), webSearch: true },
    openrouter: builtIn('openrouter'),
    cohere: builtIn('cohere'),
    google: builtIn('google'),
    artificialanalysis: { enabled: false, apiKey: "", endpoints: ["https://artificialanalysis.ai/api/models", "https://artificialanalysis.ai/api/providers"] },
    ollama: { ...builtIn('ollama'), protocol: 'ollama' as const }
};

/** Model choices per provider, from the shared list in constants/apiProviders. */
export const MODEL_OPTIONS: Record<string, { label: string, value: string }[]> =
    Object.fromEntries(API_PROVIDERS.map(provider => [provider.key, provider.models]));
