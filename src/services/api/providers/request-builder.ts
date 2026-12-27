/**
 * Turns a provider configuration and two prompts into one HTTP request.
 *
 * The shape of the request (path, auth header, body) depends on the protocol alone. The
 * saved base URL only says which server to send it to. The protocol goes back with the
 * request, because the reply must be read with the same one (see reply-parser).
 *
 * `temperature` is never sent: current Claude and OpenAI reasoning models refuse it, and
 * Gemini ignores it.
 */
import { ProviderCfg } from "../../../types";
import { getCatalogModel, getProviderDefinition, isRetiredModel } from "../../../constants/apiProviders";
import { ProviderError } from "./provider-error";

export type ProviderProtocol = 'openai' | 'anthropic' | 'google' | 'cohere' | 'ollama';
export type ReplyMode = 'text' | 'json';

export interface ProviderRequest {
    url: string;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: Record<string, unknown>;
    protocol: ProviderProtocol;
    /** The model asked for. It differs from the saved one when that one was retired. */
    model: string;
}

const OWN_PROTOCOL: Record<string, ProviderProtocol> = {
    anthropic: 'anthropic', google: 'google', cohere: 'cohere', ollama: 'ollama',
};
/** Servers known to accept OpenAI's JSON mode. Others answer 400, so there the prompt has to do. */
const OPENAI_JSON_MODE = new Set(['openai', 'openrouter', 'deepseek']);

/** Claude needs a limit in every request. It covers thinking as well as the answer. */
const ANTHROPIC_MAX_TOKENS = 16_000;
const UNKNOWN_MODEL_MAX_TOKENS = 8_192;

/** A saved protocol wins, then the provider's own. "other" means OpenAI-compatible. */
export function resolveProtocol(key: string, cfg: Pick<ProviderCfg, 'protocol'>): ProviderProtocol {
    const saved = cfg.protocol as string | undefined;
    if (saved === 'anthropic' || saved === 'google' || saved === 'ollama' || saved === 'openai') return saved;
    return saved ? 'openai' : OWN_PROTOCOL[key] ?? 'openai';
}

const hostOf = (url: string) => {
    try { return new URL(url).host; } catch { return ''; }
};

/** The server address without a trailing slash. */
export function resolveBaseUrl(key: string, cfg: ProviderCfg): string {
    const protocol = resolveProtocol(key, cfg);
    const official = getProviderDefinition(cfg.isCustom ? protocol : key)?.defaultBaseUrl;
    // A custom OpenAI-compatible provider is somebody else's server: never guess it is OpenAI.
    const fallback = cfg.isCustom && protocol === 'openai' ? '' : official ?? '';
    const base = (cfg.baseUrl?.trim() || fallback).replace(/\/+$/, '');
    if (!base) throw new ProviderError('no-base-url', { provider: cfg.name || key });
    return base;
}

/**
 * The model to ask for. A retired or missing one becomes the provider's default, but only on
 * the provider's own server: a gateway may still serve any name.
 */
export function resolveModel(key: string, cfg: ProviderCfg): { model: string; replaced?: string } {
    const saved = cfg.model?.trim() ?? '';
    const provider = cfg.isCustom ? undefined : getProviderDefinition(key);
    if (!provider) return { model: saved };
    if (!saved) return { model: provider.defaultModel };
    const ownServer = !cfg.baseUrl?.trim() || hostOf(cfg.baseUrl) === hostOf(provider.defaultBaseUrl);
    return ownServer && isRetiredModel(key, saved)
        ? { model: provider.defaultModel, replaced: saved }
        : { model: saved };
}

/** Auth and protocol headers, then the user's own headers, which win whatever their case. */
export function buildHeaders(protocol: ProviderProtocol, apiKey: string, extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { 'Accept': 'application/json', 'Content-Type': 'application/json' };
    if (protocol === 'anthropic') {
        headers['anthropic-version'] = '2023-06-01';
        if (apiKey) headers['x-api-key'] = apiKey;
    } else if (protocol === 'google') {
        if (apiKey) headers['x-goog-api-key'] = apiKey;
    } else if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
    }
    for (const [name, value] of Object.entries(extra ?? {})) {
        if (typeof value !== 'string') continue;
        const existing = Object.keys(headers).find(h => h.toLowerCase() === name.toLowerCase());
        if (existing) delete headers[existing];
        headers[name] = value;
    }
    return headers;
}

/** Adds the API version when the saved address is only a host. */
const withVersion = (base: string, version: string) => (/^https?:\/\/[^/]+$/.test(base) ? `${base}/${version}` : base);

/**
 * Ollama's default context can be 4,096 tokens and it drops the start of a longer prompt
 * without saying so. Few fixed sizes, because Ollama reloads the model when the size changes.
 */
export function ollamaContextSize(promptChars: number): number {
    const needed = Math.ceil(promptChars / 3) + 4_096;
    return needed <= 8_192 ? 8_192 : needed <= 16_384 ? 16_384 : 32_768;
}

export function buildProviderRequest(
    key: string,
    cfg: ProviderCfg,
    systemPrompt: string,
    userPrompt: string,
    apiKey: string,
    mode: ReplyMode
): ProviderRequest {
    const protocol = resolveProtocol(key, cfg);
    const base = resolveBaseUrl(key, cfg);
    const { model } = resolveModel(key, cfg);
    if (!model) throw new ProviderError('no-model', { provider: cfg.name || key });

    const json = mode === 'json';
    const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
    ];
    const request = (url: string, body: Record<string, unknown>): ProviderRequest =>
        ({ url, method: 'POST', headers: buildHeaders(protocol, apiKey, cfg.headers), body, protocol, model });

    switch (protocol) {
        case 'anthropic':
            return request(`${withVersion(base, 'v1')}/messages`, {
                model,
                max_tokens: Math.min(ANTHROPIC_MAX_TOKENS, getCatalogModel('anthropic', model)?.maxOutput ?? UNKNOWN_MODEL_MAX_TOKENS),
                system: systemPrompt,
                messages: [messages[1]],
            });
        case 'google':
            return request(`${withVersion(base, 'v1beta')}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`, {
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                ...(json ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
            });
        case 'cohere':
            // The saved address ends in /v1, which lists models. Chat is /v2.
            return request(`${base.replace(/\/v\d+$/, '')}/v2/chat`, {
                model, messages, stream: false,
                ...(json ? { response_format: { type: 'json_object' } } : {}),
            });
        case 'ollama':
            return request(`${base.replace(/\/(api|v1)$/, '')}/api/chat`, {
                model, messages, stream: false,
                options: { num_ctx: ollamaContextSize(systemPrompt.length + userPrompt.length) },
                ...(json ? { format: 'json' } : {}),
            });
        default:
            return request(`${base.replace(/\/chat\/completions$/, '')}/chat/completions`, {
                model, messages,
                ...(json && !cfg.isCustom && OPENAI_JSON_MODE.has(key) ? { response_format: { type: 'json_object' } } : {}),
            });
    }
}
