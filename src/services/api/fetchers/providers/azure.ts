/**
 * Azure AI Foundry fetcher: the models Azure hosts itself.
 *
 * Source: POST https://api.catalog.azureml.ms/asset-gallery/v1.0/models, the public list behind
 * the Foundry model catalogue (no key). Microsoft does not document it, so a change of format
 * must show as an error (requireList).
 * Shape: { totalCount, continuationToken, summaries: [{ name, displayName, publisher, ... }] }.
 *
 * The whole list has over 16,000 rows, nearly all copies of Hugging Face models, so only
 * models offered through an API are asked for. A model made by one company and hosted by
 * another names its maker in `filterAuthor` ("GLM 5.3" is by Z.ai, published by Fireworks).
 */

import { Domain, Model } from '../../../../types';
import { hasNoContext } from '../../../../utils/sourceCleanup';
import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate } from '../../utils/date-utils';
import { classifyImageInput } from '../../utils/domain-utils';
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson, withRateLimitRetry } from '../../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../../utils/source-result';
import { COMMERCIAL_API_HOSTING, inferDomainFromId, namespacedId } from './_shared';

const LIST_URL = 'https://api.catalog.azureml.ms/asset-gallery/v1.0/models';
const SOURCE = 'Azure AI Foundry';
const FILTERS = [
    { field: 'DeploymentOptions', operator: 'eq', values: ['UnifiedEndpointMaaS', 'Serverless API', 'AOAI'] },
    { field: 'Labels', operator: 'eq', values: ['latest'] },
];
const PAGE_SIZE = 100;
/** The filtered list has about 400 rows. This only stops a list that never ends. */
const MAX_PAGES = 20;

export interface AzureModel {
    name: string;
    displayName?: string | null;
    publisher?: string | null;
    filterAuthor?: string | null;
    summary?: string | null;
    license?: string | null;
    lifecycle?: string | null;
    createdTime?: string | null;
    keywords?: string[] | null;
    inferenceTasks?: string[] | null;
    modelCapabilities?: string[] | null;
    modelLimits?: {
        textLimits?: { inputContextWindow?: number | null } | null;
        supportedInputModalities?: string[] | null;
    } | null;
}

const TASK_DOMAINS: [task: string, domain: Domain][] = [
    ['text-to-image', 'ImageGen'], ['image-to-image', 'ImageGen'],
    ['video-generation', 'VideoGen'], ['text-to-video', 'VideoGen'],
    ['automatic-speech-recognition', 'ASR'], ['speech-to-text', 'ASR'],
    ['text-to-speech', 'TTS'], ['audio-generation', 'Audio'], ['embeddings', 'Embedding'],
];
const CHAT_TASKS = ['chat-completion', 'messages', 'responses', 'completions', 'text-generation'];

function domainOf(raw: AzureModel): Domain {
    const tasks = raw.inferenceTasks || [];
    if (tasks.some(task => CHAT_TASKS.includes(task))) {
        const byName = inferDomainFromId(raw.name);
        const inputs = raw.modelLimits?.supportedInputModalities || [];
        if (byName !== 'LLM' || !inputs.includes('image')) return byName;
        return classifyImageInput(raw.name, inputs.includes('audio') || inputs.includes('video'));
    }
    return TASK_DOMAINS.find(([task]) => tasks.includes(task))?.[1] ?? inferDomainFromId(raw.name, 'Other');
}

/**
 * Azure cuts the labels of OpenAI models short: GPT-6.3 Astra and GPT-6.2 Sol are both "OpenAI gpt",
 * and "gpt-5.4-pro" is "OpenAI gpt-5.4". The model id is exact, and other sources use it too.
 */
const nameOf = (raw: AzureModel): string =>
    (raw.publisher === 'OpenAI' ? raw.name : raw.displayName || raw.name).replace(/\s*\(gated\)$/i, '');

/** Map one catalogue row to the canonical Model record. Pure. */
export function mapAzureModel(raw: AzureModel): Model {
    const contextWindow = raw.modelLimits?.textLimits?.inputContextWindow;
    const named = raw.license && !/^(custom|other)$/i.test(raw.license);
    return {
        id: namespacedId('azure', raw.name.toLowerCase()),
        name: nameOf(raw),
        description: raw.summary || null,
        provider: raw.filterAuthor || raw.publisher || null,
        domain: domainOf(raw),
        source: SOURCE,
        url: `https://ai.azure.com/catalog/models/${encodeURIComponent(raw.name)}`,
        repo: null,
        license: named ? licenseInfoFrom(raw.license) : UNKNOWN_LICENSE,
        pricing: [],
        // The date is when Azure added this version, not when the model came out.
        updated_at: normalizeDate(raw.createdTime),
        release_date: null,
        tags: Array.from(new Set(['api', ...(raw.modelCapabilities || []), ...(raw.keywords || []).map(word => word.toLowerCase())])),
        parameters: null,
        context_window: contextWindow && !hasNoContext(domainOf(raw)) ? String(contextWindow) : null,
        indemnity: 'None',
        data_provenance: null,
        usage_restrictions: [],
        hosting: { ...COMMERCIAL_API_HOSTING },
        downloads: null,
    };
}

export const azureFetcher: Fetcher = {
    id: 'azure-ai-foundry',
    name: SOURCE,
    isEnabled: (options: SyncOptions) => options.dataSources?.['azure-ai-foundry'] === true,
    async fetch(_options, callbacks): Promise<SyncResult> {
        const signal = callbacks?.abortSignal;
        const parts = trackParts();
        const models = new Map<string, Model>();
        let continuationToken: string | null | undefined;

        for (let page = 1; page <= MAX_PAGES; page++) {
            const body = { filters: FILTERS, pageSize: PAGE_SIZE, ...(continuationToken ? { continuationToken } : {}) };
            const data = await parts.attempt(async () => {
                const answer = await withRateLimitRetry(
                    () => fetchSourceJson<{ summaries?: unknown; continuationToken?: string | null }>(LIST_URL, { body, signal }), signal);
                return { rows: requireList<AzureModel>(answer?.summaries, SOURCE), next: answer.continuationToken };
            });
            if (!data) break;
            const usable = (row: AzureModel) => row?.name && !/^retired$/i.test(row.lifecycle || '');
            for (const model of parts.mapEach(data.rows, row => (usable(row) ? mapAzureModel(row) : null))) {
                if (!models.has(model.id)) models.set(model.id, model);
            }
            // Only the token says if there is more: a page can hold nothing but retired models.
            if (!data.next) break;
            if (data.next === continuationToken || page === MAX_PAGES) {
                parts.note(`${SOURCE} did not come to an end after ${page} pages, so the list may not be complete.`);
                break;
            }
            continuationToken = data.next;
        }
        const found = Array.from(models.values());
        return toSyncResult(found, parts.finish(found.length));
    },
};
