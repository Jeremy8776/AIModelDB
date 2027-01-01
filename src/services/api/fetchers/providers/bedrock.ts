/**
 * AWS Bedrock fetcher.
 *
 * Source: GET https://bedrock.us-east-1.amazonaws.com/foundation-models (ListFoundationModels).
 * Needs an Amazon Bedrock API key, sent as a bearer token. No AWS signature is needed with one.
 * Shape: { modelSummaries: [{ modelId, modelName, providerName, inputModalities,
 *         outputModalities, modelLifecycle: { status, startOfLifeTime } }] }.
 *
 * Built from the AWS API reference. It has not been read with a real key yet.
 * shortcut: one region, US East (N. Virginia). Add a region setting if someone needs another list.
 */

import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { Domain, Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate } from '../../utils/date-utils';
import { classifyImageInput } from '../../utils/domain-utils';
import { withRateLimitRetry } from '../../utils/source-http';
import { requireList, skipWithoutKey, toSyncResult } from '../../utils/source-result';
import { COMMERCIAL_API_HOSTING, fetchProviderJson, inferDomainFromId, namespacedId } from './_shared';

const LIST_URL = 'https://bedrock.us-east-1.amazonaws.com/foundation-models';
const SOURCE = 'AWS Bedrock';

export interface BedrockModel {
    modelId: string;
    modelName?: string;
    providerName?: string;
    inputModalities?: string[];
    outputModalities?: string[];
    modelLifecycle?: { status?: string; startOfLifeTime?: string } | null;
}

function domainOf(raw: BedrockModel): Domain {
    const has = (list: string[] | undefined, value: string) => (list || []).includes(value);
    if (has(raw.outputModalities, 'EMBEDDING')) return 'Embedding';
    if (has(raw.outputModalities, 'VIDEO')) return 'VideoGen';
    if (has(raw.outputModalities, 'IMAGE')) return 'ImageGen';
    const name = `${raw.modelId} ${raw.modelName || ''}`;
    const byName = inferDomainFromId(name);
    if (byName !== 'LLM' || !has(raw.inputModalities, 'IMAGE')) return byName;
    return classifyImageInput(name, has(raw.inputModalities, 'VIDEO') || has(raw.inputModalities, 'SPEECH'));
}

/** Map one API row to the canonical Model record. Pure. */
export function mapBedrockModel(raw: BedrockModel): Model {
    const status = raw.modelLifecycle?.status?.toLowerCase();
    return {
        id: namespacedId('bedrock', raw.modelId),
        name: raw.modelName || raw.modelId,
        description: null,
        provider: raw.providerName || null,
        domain: domainOf(raw),
        source: SOURCE,
        url: null,
        repo: null,
        // Some of these models have open weights, and the API does not say which, or on what terms.
        license: UNKNOWN_LICENSE,
        pricing: [],
        updated_at: normalizeDate(raw.modelLifecycle?.startOfLifeTime),
        release_date: null,
        tags: ['api', 'commercial', ...(status && status !== 'active' ? [status] : [])],
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: null,
        usage_restrictions: [],
        hosting: { ...COMMERCIAL_API_HOSTING },
        downloads: null,
    };
}

/** "name-v1:0:48k" is a reserved-capacity size of "name-v1:0", not another model. */
const isCapacityVariant = (modelId: string): boolean => /:\d+:[^:]+$/.test(modelId);

export const bedrockFetcher: Fetcher = {
    id: 'aws-bedrock',
    name: SOURCE,
    isEnabled: (options: SyncOptions) => options.dataSources?.['aws-bedrock'] === true && !!options.bedrockApiKey?.trim(),
    async fetch(options, callbacks): Promise<SyncResult> {
        const key = options.bedrockApiKey?.trim();
        if (!key) return skipWithoutKey(SOURCE);
        const signal = callbacks?.abortSignal;
        const data = await withRateLimitRetry(
            () => fetchProviderJson<{ modelSummaries?: unknown }>(LIST_URL, { Authorization: `Bearer ${key}` }, signal), signal);
        return toSyncResult(requireList<BedrockModel>(data?.modelSummaries, SOURCE)
            .filter(row => row?.modelId && !isCapacityVariant(row.modelId))
            .map(mapBedrockModel));
    },
};
