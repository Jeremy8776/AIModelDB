/**
 * Cohere models fetcher.
 *
 * Source: https://api.cohere.com/v1/models
 * Auth: `Authorization: Bearer <key>`.
 * Shape: { models: [{ name, endpoints: ["chat","embed","rerank","classify"],
 *         finetuned, context_length, tokenizer_url, supports_vision, features }],
 *         next_page_token }.
 * The key comes from the existing `cohere` entry in Settings > API Config.
 * Fine-tuned models are account-private, so they are skipped.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { isModelComplete } from '../../filtering';
import { classifyImageInput } from '../../utils/domain-utils';
import {
    fetchProviderJson,
    namespacedId,
    COMMERCIAL_API_LICENSE,
    COMMERCIAL_API_HOSTING,
} from './_shared';

export const COHERE_MODELS_URL = 'https://api.cohere.com/v1/models?page_size=1000';
const SOURCE = 'Cohere';

interface RawCohereModel {
    name: string;
    endpoints?: string[];
    finetuned?: boolean;
    context_length?: number | null;
    tokenizer_url?: string | null;
    supports_vision?: boolean;
    features?: string[] | null;
    is_deprecated?: boolean;
}

interface CohereResponse {
    models?: RawCohereModel[];
    next_page_token?: string;
}

function cohereDomain(raw: RawCohereModel): Model['domain'] {
    const endpoints = (raw.endpoints || []).map(e => e.toLowerCase());
    if (endpoints.includes('chat') || endpoints.includes('generate') || endpoints.includes('summarize')) {
        return raw.supports_vision ? classifyImageInput(raw.name) : 'LLM';
    }
    // A classify-only model returns a label, not content.
    if (endpoints.includes('classify')) return 'Decision';
    return 'Other';
}

/**
 * Map a raw Cohere model into the canonical Model record. Pure.
 */
export function mapCohereModel(raw: RawCohereModel): Model {
    const tags = ['api', 'commercial', 'cohere'];
    (raw.endpoints || []).forEach(e => tags.push(`endpoint:${e}`));
    (raw.features || []).forEach(f => tags.push(f));
    if (raw.supports_vision) tags.push('vision');
    if (raw.is_deprecated) tags.push('deprecated');

    return {
        id: namespacedId('cohere', raw.name),
        name: raw.name,
        description: null,
        provider: 'Cohere',
        domain: cohereDomain(raw),
        source: SOURCE,
        url: 'https://docs.cohere.com/docs/models',
        repo: null,
        license: COMMERCIAL_API_LICENSE,
        pricing: [],
        updated_at: null,
        release_date: null,
        tags,
        parameters: null,
        context_window: raw.context_length ? String(raw.context_length) : null,
        indemnity: 'Unknown',
        data_provenance: 'Commercial',
        usage_restrictions: raw.is_deprecated ? ['Deprecated'] : [],
        hosting: { ...COMMERCIAL_API_HOSTING, providers: ['Cohere'] },
        downloads: null,
        analytics: {},
    };
}

export async function fetchCohereModels(apiKey: string, abortSignal?: AbortSignal): Promise<SyncResult> {
    const headers = { Authorization: `Bearer ${apiKey}` };
    const data = await fetchProviderJson<CohereResponse>(COHERE_MODELS_URL, headers, abortSignal);
    const list = Array.isArray(data?.models) ? data.models : [];
    const models = list.filter(m => m?.name && !m.finetuned).map(mapCohereModel);
    return {
        complete: models.filter(isModelComplete),
        flagged: models.filter(m => !isModelComplete(m)),
    };
}

const getKey = (options: SyncOptions): string => (options.apiConfig?.cohere?.apiKey || '').trim();

export const cohereFetcher: Fetcher = {
    id: 'cohere',
    name: 'Cohere',
    isEnabled: (options: SyncOptions) => options.dataSources?.cohere === true && getKey(options).length > 0,
    async fetch(options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        const key = getKey(options);
        if (!key) {
            console.log('[Cohere] Skipping fetch: no API key provided');
            return { complete: [], flagged: [] };
        }
        try {
            return await fetchCohereModels(key, callbacks?.abortSignal);
        } catch (err: any) {
            if (err?.name === 'AbortError') throw err;
            console.error('[Cohere] Fetch error:', err?.message || err);
            return { complete: [], flagged: [] };
        }
    },
};
