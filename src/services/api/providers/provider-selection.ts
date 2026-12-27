/**
 * Which AI provider a feature may use, decided in one place so that the button, the cost
 * estimate and the call itself always agree.
 */
import { ApiDir, ProviderCfg } from "../../../types";
import { resolveProtocol } from "./request-builder";

/** In the same settings list, but a data source and not a language model. */
const NOT_A_MODEL_PROVIDER = new Set(['artificialanalysis']);

/** Perplexity searches the web, which suits looking up facts, so it is tried first. */
const WEB_SEARCH_PROVIDER = 'perplexity';
const FALLBACK_ORDER = ['anthropic', 'openai', 'google', 'deepseek', 'cohere', 'openrouter', 'ollama'];

export interface SelectedProvider {
    key: string;
    cfg: ProviderCfg;
    webSearch: boolean;
}

/** Ollama runs on the user's own machine and needs no key. */
export function needsNoKey(key: string, cfg: Pick<ProviderCfg, 'protocol'>): boolean {
    return resolveProtocol(key, cfg) === 'ollama';
}

/** Switched on, a language model, and callable: it has a key or needs none. */
export function isUsableProvider(key: string, cfg: ProviderCfg | undefined): cfg is ProviderCfg {
    if (!cfg?.enabled || NOT_A_MODEL_PROVIDER.has(key)) return false;
    return needsNoKey(key, cfg) || !!cfg.apiKey?.trim();
}

export function usableProviderKeys(apiConfig: ApiDir | undefined): string[] {
    return Object.keys(apiConfig ?? {}).filter(key => isUsableProvider(key, apiConfig?.[key]));
}

/** Web search first, then the user's preferred provider, the built-in ones, and custom ones last. */
export function selectProvider(apiConfig: ApiDir | undefined, preferred?: string | null): SelectedProvider | null {
    const usable = usableProviderKeys(apiConfig);
    const key = [WEB_SEARCH_PROVIDER, preferred, ...FALLBACK_ORDER, ...usable].find(k => !!k && usable.includes(k));
    const cfg = key ? apiConfig?.[key] : undefined;
    return key && cfg ? { key, cfg, webSearch: key === WEB_SEARCH_PROVIDER } : null;
}
