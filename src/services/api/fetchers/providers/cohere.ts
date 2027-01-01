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

import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { requireList, skipWithoutKey, toSyncResult } from '../../utils/source-result';
import { classifyImageInput } from '../../utils/domain-utils';
import {
    fetchProviderJson,
    namespacedId,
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
    // Embedding models also offer "classify", so that one is asked last.
    if (endpoints.some(e => e.startsWith('embed') || e === 'rerank')) return 'Embedding';
    return endpoints.includes('classify') ? 'Classifier' : 'Other';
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
        // No page per model. The merge layer matches on url, so a shared page must stay in links.
        url: null,
        links: [{ label: 'Cohere models', url: 'https://docs.cohere.com/docs/models' }],
        repo: null,
        // Some of these models have open weights, and the API does not say which, or on what terms.
        license: UNKNOWN_LICENSE,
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
    const models = requireList<RawCohereModel>(data?.models, SOURCE).filter(m => m?.name && !m.finetuned).map(mapCohereModel);
    return toSyncResult(models);
}

const getKey = (options: SyncOptions): string => (options.apiConfig?.cohere?.apiKey || '').trim();

export const cohereFetcher: Fetcher = {
    id: 'cohere',
    name: 'Cohere',
    isEnabled: (options: SyncOptions) => options.dataSources?.cohere === true && getKey(options).length > 0,
    async fetch(options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        const key = getKey(options);
        return key ? fetchCohereModels(key, callbacks?.abortSignal) : skipWithoutKey('Cohere');
    },
};
