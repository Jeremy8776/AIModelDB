/**
 * Google Gemini API models fetcher.
 *
 * Source: https://generativelanguage.googleapis.com/v1beta/models
 * Auth: `x-goog-api-key: <key>` header (never the `?key=` query form, which
 * would put the key in URLs and logs). The header must be in
 * electron/security.js ALLOWED_HEADERS to survive the proxy.
 * Shape: { models: [{ name: "models/<id>", displayName, description,
 *         inputTokenLimit, outputTokenLimit, supportedGenerationMethods }],
 *         nextPageToken }.
 * The key comes from the existing `google` entry in Settings > API Config.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { isModelComplete } from '../../filtering';
import {
    fetchProviderJson,
    inferDomainFromId,
    namespacedId,
    COMMERCIAL_API_LICENSE,
    COMMERCIAL_API_HOSTING,
} from './_shared';

export const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000';
const SOURCE = 'Google Gemini API';
const SOURCE_KEY = 'google-gemini';
const MAX_PAGES = 5;

interface RawGeminiModel {
    name: string;                    // "models/gemini-2.5-pro"
    displayName?: string;
    description?: string;
    version?: string;
    inputTokenLimit?: number;
    outputTokenLimit?: number;
    supportedGenerationMethods?: string[];
}

interface GeminiResponse {
    models?: RawGeminiModel[];
    nextPageToken?: string;
}

function geminiDomain(id: string, methods: string[]): Model['domain'] {
    const generates = methods.some(m => /generateContent|bidiGenerateContent|predict/i.test(m));
    if (!generates && methods.some(m => /embed/i.test(m))) return 'Other';
    return inferDomainFromId(id, 'LLM');
}

/**
 * Map a raw Gemini API model into the canonical Model record. Pure.
 */
export function mapGeminiModel(raw: RawGeminiModel): Model {
    const id = (raw.name || '').replace(/^models\//, '');
    const methods = raw.supportedGenerationMethods || [];
    const tags = ['api', 'commercial', 'google', ...methods.map(m => `method:${m}`)];

    return {
        id: namespacedId(SOURCE_KEY, id),
        name: raw.displayName || id,
        description: raw.description ?? null,
        provider: 'Google',
        domain: geminiDomain(id, methods),
        source: SOURCE,
        url: `https://ai.google.dev/gemini-api/docs/models#${id}`,
        repo: null,
        license: COMMERCIAL_API_LICENSE,
        pricing: [],
        updated_at: null,
        release_date: null,
        tags,
        parameters: null,
        context_window: raw.inputTokenLimit ? String(raw.inputTokenLimit) : null,
        indemnity: 'Unknown',
        data_provenance: 'Commercial',
        usage_restrictions: [],
        hosting: { ...COMMERCIAL_API_HOSTING, providers: ['Google'] },
        downloads: null,
        analytics: raw.outputTokenLimit ? { max_output_tokens: raw.outputTokenLimit } : {},
    };
}

export async function fetchGeminiModels(apiKey: string, abortSignal?: AbortSignal): Promise<SyncResult> {
    const headers = { 'x-goog-api-key': apiKey };
    const models: Model[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < MAX_PAGES; page++) {
        const url = pageToken ? `${GEMINI_MODELS_URL}&pageToken=${encodeURIComponent(pageToken)}` : GEMINI_MODELS_URL;
        const data = await fetchProviderJson<GeminiResponse>(url, headers, abortSignal);
        (data?.models || []).filter(m => m?.name).forEach(m => models.push(mapGeminiModel(m)));
        pageToken = data?.nextPageToken;
        if (!pageToken) break;
    }

    return {
        complete: models.filter(isModelComplete),
        flagged: models.filter(m => !isModelComplete(m)),
    };
}

const getKey = (options: SyncOptions): string => (options.apiConfig?.google?.apiKey || '').trim();

export const geminiFetcher: Fetcher = {
    id: SOURCE_KEY,
    name: 'Google Gemini API',
    isEnabled: (options: SyncOptions) => options.dataSources?.[SOURCE_KEY] === true && getKey(options).length > 0,
    async fetch(options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        const key = getKey(options);
        if (!key) {
            console.log('[Gemini] Skipping fetch: no API key provided');
            return { complete: [], flagged: [] };
        }
        try {
            return await fetchGeminiModels(key, callbacks?.abortSignal);
        } catch (err: any) {
            if (err?.name === 'AbortError') throw err;
            console.error('[Gemini] Fetch error:', err?.message || err);
            return { complete: [], flagged: [] };
        }
    },
};
