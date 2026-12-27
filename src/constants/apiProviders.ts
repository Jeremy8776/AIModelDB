/**
 * The one list of built-in AI providers, their models, prices and output limits.
 *
 * Settings, the default configuration, the request builder and the validation cost
 * estimate all read this file, so a model id is written down in one place only.
 *
 * Every id, price and limit below was checked against the provider's own documentation
 * or live model list on 27/12/2026. Do not add one from memory. Prices are USD per one
 * million tokens; leave a price or limit out when the provider does not publish it.
 */
export interface CatalogModel {
    value: string;
    label: string;
    /** USD per one million tokens. */
    price?: { input: number; output: number };
    /** The most tokens one reply can hold. */
    maxOutput?: number;
}

export interface ApiProviderDefinition {
    key: string;
    name: string;
    /** Offered until the provider's live list has been fetched. */
    models: CatalogModel[];
    /** Used when none is chosen, or the chosen one was retired. Empty: the user must choose. */
    defaultModel: string;
    showBaseUrl: boolean;
    defaultBaseUrl: string;
    /** Runs on this machine: no API key needed. */
    isLocal?: boolean;
    /** Ids the provider no longer serves, or stops serving on `from` (YYYY-MM-DD). */
    retired?: { pattern: RegExp; from?: string }[];
}

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

export const API_PROVIDERS: ApiProviderDefinition[] = [
    {
        key: 'ollama',
        name: 'Ollama (Local)',
        models: [], // only the models the user has installed
        defaultModel: '',
        showBaseUrl: true,
        defaultBaseUrl: DEFAULT_OLLAMA_URL,
        isLocal: true
    },
    {
        key: 'anthropic',
        name: 'Anthropic',
        models: [
            { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', price: { input: 0.1, output: 0.5 }, maxOutput: 128_000 },
            { value: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6', price: { input: 2, output: 10 }, maxOutput: 128_000 },
            { value: 'claude-opus-5-6', label: 'Claude Opus 5.6', price: { input: 4, output: 20 }, maxOutput: 128_000 },
        ],
        defaultModel: 'claude-haiku-5-5',
        showBaseUrl: false,
        defaultBaseUrl: 'https://api.anthropic.com/v1',
        retired: [
            { pattern: /^claude-(2|3|instant)\b/ },
            { pattern: /^claude-(opus|sonnet)-4-(0|20250514)$/ },
            { pattern: /^claude-opus-4-1(-20250805)?$/ },
            { pattern: /^claude-sonnet-4-5(-20250929)?$/ },
            { pattern: /^claude-opus-4-5(-20251101)?$/, from: '2027-01-22' },
        ]
    },
    {
        key: 'openai',
        name: 'OpenAI',
        models: [
            { value: 'gpt-6-luna', label: 'GPT-6 Luna', price: { input: 0.1, output: 0.5 }, maxOutput: 128_000 },
            { value: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', price: { input: 1, output: 5 } },
            { value: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', price: { input: 2, output: 10 } },
        ],
        defaultModel: 'gpt-6-luna',
        showBaseUrl: true,
        defaultBaseUrl: 'https://api.openai.com/v1',
        retired: [
            { pattern: /^gpt-3\.5-turbo/ },
            { pattern: /^gpt-4(-turbo|-32k|-\d{4})?(-.*)?$/ },
            { pattern: /^gpt-4\.1-nano/ },
            { pattern: /^gpt-5(-mini|-nano)?(-\d{4}-\d{2}-\d{2})?$/ },
            { pattern: /^gpt-(4o|4\.1)(-mini)?(-\d{4}-\d{2}-\d{2})?$/, from: '2027-01-14' },
        ]
    },
    {
        key: 'google',
        name: 'Google',
        models: [
            { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', price: { input: 0.3, output: 2.5 } },
            // Introductory price until 31/12/2026; the later one is listed so the estimate is never too low.
            { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', price: { input: 1.5, output: 7.5 } },
            { value: 'gemini-4-carbon', label: 'Gemini 4 Carbon', price: { input: 4, output: 20 } },
        ],
        defaultModel: 'gemini-3.5-flash-lite',
        showBaseUrl: false,
        defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        retired: [
            { pattern: /^gemini-(1\.|2\.0-|3-pro-preview|4-argon|pro$|pro-vision)/ },
            { pattern: /^gemini-3\.1-flash-lite/, from: '2027-05-07' },
        ]
    },
    {
        key: 'deepseek',
        name: 'DeepSeek',
        models: [
            // Priced by time of day; the higher rate is listed.
            { value: 'deepseek-flash', label: 'DeepSeek Flash', price: { input: 0.3, output: 1.2 } },
            { value: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
        ],
        defaultModel: 'deepseek-flash',
        showBaseUrl: true,
        defaultBaseUrl: 'https://api.deepseek.com/v1',
        retired: [{ pattern: /^deepseek-(chat|reasoner|coder)$/ }]
    },
    {
        key: 'perplexity',
        name: 'Perplexity',
        models: [
            { value: 'sonar', label: 'Sonar' },
            { value: 'sonar-pro', label: 'Sonar Pro' },
            { value: 'sonar-reasoning-pro', label: 'Sonar Reasoning Pro' },
            { value: 'sonar-deep-research', label: 'Sonar Deep Research' },
        ],
        defaultModel: 'sonar',
        showBaseUrl: true,
        defaultBaseUrl: 'https://api.perplexity.ai',
        retired: [{ pattern: /^sonar-(small|large|reasoning)$/ }]
    },
    {
        key: 'openrouter',
        name: 'OpenRouter',
        models: [
            { value: 'openrouter/auto', label: 'Auto (OpenRouter chooses, price varies)' },
            { value: 'openai/gpt-6-luna', label: 'OpenAI GPT-6 Luna' },
            { value: 'anthropic/claude-haiku-5.5', label: 'Anthropic Claude Haiku 5.5' },
            { value: 'google/gemini-3.5-flash-lite', label: 'Google Gemini 3.5 Flash-Lite' },
            { value: 'meta-llama/llama-3.3-70b-instruct', label: 'Meta Llama 3.3 70B' },
        ],
        // A fixed low price: "auto" may pick an expensive model for thousands of records.
        defaultModel: 'openai/gpt-6-luna',
        showBaseUrl: true,
        defaultBaseUrl: 'https://openrouter.ai/api/v1',
        retired: [{ pattern: /^(anthropic\/claude-3\.5-sonnet|meta-llama\/llama-3-70b-instruct)$/ }]
    },
    {
        key: 'cohere',
        name: 'Cohere',
        models: [
            { value: 'command-a-plus-05-2026', label: 'Command A+', maxOutput: 64_000 },
            { value: 'command-a-03-2025', label: 'Command A', maxOutput: 8_000 },
            { value: 'command-r-08-2024', label: 'Command R (08-2024)', maxOutput: 4_000 },
            { value: 'command-r7b-12-2024', label: 'Command R7B', maxOutput: 4_000 },
        ],
        defaultModel: 'command-a-plus-05-2026',
        showBaseUrl: false,
        defaultBaseUrl: 'https://api.cohere.com/v1',
        retired: [{ pattern: /^command(-light|-r|-r-plus|-r-03-2024|-r-plus-04-2024)?$/ }]
    }
];

export function getProviderDefinition(key: string): ApiProviderDefinition | undefined {
    return API_PROVIDERS.find(provider => provider.key === key);
}

export function getCatalogModel(providerKey: string, model: string): CatalogModel | undefined {
    return getProviderDefinition(providerKey)?.models.find(entry => entry.value === model);
}

export function isRetiredModel(providerKey: string, model: string, today = new Date()): boolean {
    const date = today.toISOString().slice(0, 10);
    return (getProviderDefinition(providerKey)?.retired ?? [])
        .some(rule => rule.pattern.test(model) && (!rule.from || rule.from <= date));
}
