/**
 * Calls to the configured AI providers. Each call is built (request-builder), sent
 * (transport) and read (reply-parser) with one protocol, so the three always agree.
 */
import { Model, ProviderCfg } from "../../../types";
import { safeJsonFromText } from "../../../utils/format";
import { globalRateLimiter } from '../../rateLimiter';
import { raceAbort } from "../../sync/syncSession";
import { getEffectiveApiKey } from './api-key-manager';
import { ProviderError, kindFromStatus } from './provider-error';
import { needsNoKey } from './provider-selection';
import { ProviderReply, parseProviderReply } from './reply-parser';
import { ReplyMode, buildHeaders, buildProviderRequest, resolveBaseUrl, resolveModel, resolveProtocol } from './request-builder';
import { sendProviderRequest } from './transport';

export interface CallOptions {
    signal?: AbortSignal;
}

async function usableKey(key: string, cfg: ProviderCfg): Promise<string> {
    const apiKey = await getEffectiveApiKey(key, cfg.apiKey);
    if (!apiKey && !needsNoKey(key, cfg)) throw new ProviderError('no-key', { provider: cfg.name || key });
    return apiKey ?? '';
}

/**
 * One question, one answer, with the facts about it. A cut-off answer is returned, because
 * its first part can still be useful; callers that need all of it use callProviderText.
 */
export async function callProviderReply(
    key: string,
    cfg: ProviderCfg,
    systemPrompt: string,
    userPrompt: string,
    options: CallOptions & { mode?: ReplyMode } = {}
): Promise<ProviderReply> {
    const provider = cfg.name || key;
    const request = buildProviderRequest(key, cfg, systemPrompt, userPrompt, await usableKey(key, cfg), options.mode ?? 'text');
    const { model } = request;
    const { replaced } = resolveModel(key, cfg);
    if (replaced) console.warn(`[${provider}] "${replaced}" is no longer offered. Using "${model}" instead.`);

    await raceAbort(globalRateLimiter.waitForSlot(), options.signal);
    const raw = await sendProviderRequest(request, { provider, signal: options.signal });
    // The proxy only parses replies labelled as JSON.
    const reply = parseProviderReply(request.protocol, typeof raw === 'string' ? safeJsonFromText(raw) : raw);

    if (reply.error && !reply.text) {
        const { message, status } = reply.error;
        throw new ProviderError(status ? kindFromStatus(status, message) : 'server', { provider, model, status, detail: message });
    }
    if (reply.refused) throw new ProviderError('refused', { provider, model });
    if (!reply.text.trim()) throw new ProviderError(reply.truncated ? 'truncated' : 'bad-reply', { provider, model });
    return reply;
}

/** The whole answer as text. Throws a ProviderError when it is missing, refused or cut off. */
export async function callProviderText(
    key: string,
    cfg: ProviderCfg,
    systemPrompt: string,
    userPrompt: string,
    options: CallOptions & { mode?: ReplyMode } = {}
): Promise<string> {
    const reply = await callProviderReply(key, cfg, systemPrompt, userPrompt, options);
    if (reply.truncated) throw new ProviderError('truncated', { provider: cfg.name || key });
    return reply.text;
}

/**
 * The answer as a list of records. They come from a model and are not checked: the caller must
 * validate them before use.
 */
export async function callProviderLLM(
    key: string,
    cfg: ProviderCfg,
    systemPrompt: string,
    userPrompt: string,
    options: CallOptions = {}
): Promise<Model[]> {
    const needsHint = !/json/i.test(systemPrompt + userPrompt); // JSON mode refuses a prompt without the word
    const text = await callProviderText(key, cfg, systemPrompt, needsHint ? `${userPrompt}\n\nReturn JSON.` : userPrompt, { ...options, mode: 'json' });
    const json: unknown = safeJsonFromText(text);
    if (!json || typeof json !== 'object') throw new ProviderError('bad-reply', { provider: cfg.name || key });
    // JSON mode makes most providers wrap a list in an object: {"models": [...]}.
    const wrapped = Array.isArray(json) ? json : (json as { models?: unknown }).models;
    const rows: unknown[] = Array.isArray(wrapped) ? wrapped : [json];
    return rows.filter(row => !!row && typeof row === 'object' && Object.keys(row).length > 0) as Model[];
}

export interface ProviderModelInfo {
    id: string;
    /** USD per one million tokens, when the provider lists a price. */
    price?: { input: number; output: number };
}

/** The models a provider offers now. Throws a ProviderError when it cannot be asked. */
export async function callProvider(key: string, cfg: ProviderCfg, options: CallOptions = {}): Promise<ProviderModelInfo[]> {
    const protocol = resolveProtocol(key, cfg);
    const base = resolveBaseUrl(key, cfg);
    const data = await sendProviderRequest({
        url: protocol === 'ollama' ? `${base}/api/tags` : `${base}/models`,
        method: 'GET',
        headers: buildHeaders(protocol, await usableKey(key, cfg), cfg.headers),
        protocol,
        model: '',
    }, { provider: cfg.name || key, signal: options.signal }) as { data?: unknown; models?: unknown } | null;

    const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    return rows.flatMap((row: { id?: string; name?: string; pricing?: { prompt?: string; completion?: string } }) => {
        const id = (row?.id || row?.name || '').replace(/^models\//, '');
        if (!id) return [];
        // OpenRouter lists USD per token as text, and -1 when the price depends on the model it picks.
        const [input, output] = [row.pricing?.prompt, row.pricing?.completion].map(price => Number(price ?? NaN) * 1_000_000);
        return [{ id, ...(input >= 0 && output >= 0 ? { price: { input, output } } : {}) }];
    });
}
