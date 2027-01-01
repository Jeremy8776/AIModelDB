/**
 * OpenRouter prices, in the unit each kind of model is billed in.
 *
 * Every field is a string in US dollars, but `prompt` and `completion` change meaning with the
 * output type: tokens for chat, characters for most speech models, seconds of audio for
 * most transcription models. A price of 0 is only "free" for models billed by token. For
 * image and video rows it means "priced elsewhere", and -1 means the price varies. Neither
 * may be shown as free.
 */

import type { Pricing } from '../../../../types';

export interface OpenRouterPrices {
    prompt?: string;
    completion?: string;
    request?: string;
    input_cache_read?: string;
    input_cache_write?: string;
    image_token?: string;
    image_output?: string;
    audio_output?: string;
    [key: string]: unknown;
}

const TOKEN_OUTPUTS = new Set(['text', 'decisions', 'embeddings', 'rerank']);
const MILLION = 1_000_000;
/** $36 an hour. A row above this gives its price in another unit than the documented second. */
const MAX_PER_SECOND = 0.01;

/** A dollar amount, or null when it is missing or variable (-1). */
function dollars(value: unknown): number | null {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
}

const times = (n: number, factor: number) => Math.round(n * factor * 1e6) / 1e6;

export function openRouterPricing(model: string, url: string, prices: OpenRouterPrices | undefined, outputs: string[]): Pricing[] {
    const base = { model, currency: 'USD', url };
    const prompt = dollars(prices?.prompt);
    const completion = dollars(prices?.completion);
    const only = outputs.length === 1 ? outputs[0] : null;
    const entries: Pricing[] = [];

    if (only === 'speech' && !(prompt && completion)) {
        if (prompt) entries.push({ ...base, unit: '1M characters', input: times(prompt, MILLION), output: null, notes: 'Per 1M characters of input text' });
        else if (completion && completion <= MAX_PER_SECOND) entries.push({ ...base, unit: 'minute of audio', flat: times(completion, 60) });
    } else if (only === 'transcription' && !completion) {
        if (prompt && prompt <= MAX_PER_SECOND) entries.push({ ...base, unit: 'minute of audio', flat: times(prompt, 60) });
    } else if (prompt || completion) {
        const cacheRead = dollars(prices?.input_cache_read);
        const cacheWrite = dollars(prices?.input_cache_write);
        entries.push({
            ...base,
            unit: '1M tokens',
            input: prompt == null ? null : times(prompt, MILLION),
            output: completion == null ? null : times(completion, MILLION),
            // 0 stands for "no cache" here, as for the other prices that do not apply.
            ...(cacheRead ? { cacheRead: times(cacheRead, MILLION) } : {}),
            ...(cacheWrite ? { cacheWrite: times(cacheWrite, MILLION) } : {}),
        });
    }

    const imageOutput = dollars(prices?.image_output) || (only === 'image' ? dollars(prices?.image_token) : null);
    if (imageOutput) entries.push({ ...base, unit: '1M image tokens', input: null, output: times(imageOutput, MILLION), notes: 'Per 1M image output tokens' });
    const audioOutput = dollars(prices?.audio_output);
    if (audioOutput) entries.push({ ...base, unit: '1M audio tokens', input: null, output: times(audioOutput, MILLION), notes: 'Per 1M audio output tokens' });
    const request = dollars(prices?.request);
    if (request) entries.push({ ...base, unit: 'request', flat: request });

    // A ":free" id says so itself, whatever the model makes.
    if (!entries.length && prompt === 0 && completion === 0 && (url.endsWith(':free') || outputs.every(o => TOKEN_OUTPUTS.has(o)))) {
        entries.push({ ...base, unit: '1M tokens', input: 0, output: 0 });
    }
    return entries;
}
