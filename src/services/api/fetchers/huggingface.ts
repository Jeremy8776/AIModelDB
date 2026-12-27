/**
 * Hugging Face models fetcher: the most downloaded models, up to MODEL_CAP.
 *
 * The API returns at most 1000 models per page, whatever `limit` says, and names the next page
 * in the Link header. `expand[]` replaces the default fields, so every field we read is listed;
 * without it `lastModified` is never sent.
 * Limit: 500 requests per 5 minutes. A full pull needs 10.
 */

import { Model } from '../../../types';
import { loggers } from '../../../utils/logger';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../sync/SyncTypes';
import { normalizeDate, inferLicenseFromTags, determineDomain, inferParametersFromNameTags, licenseInfoFrom } from '../utils';
import { fetchSourcePage, withRateLimitRetry } from '../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../utils/source-result';

const logger = loggers.sync;
const SOURCE = 'HuggingFace';
const PAGE_SIZE = 1000;
const MODEL_CAP = 10_000;
const FIELDS = ['author', 'createdAt', 'downloads', 'lastModified', 'likes', 'pipeline_tag', 'tags'];

interface RawHuggingFaceModel {
    id: string;
    author?: string | null;
    createdAt?: string | null;
    lastModified?: string | null;
    downloads?: number | null;
    likes?: number | null;
    pipeline_tag?: string | null;
    tags?: string[] | null;
}

export function huggingFaceListUrl(limit = PAGE_SIZE): string {
    const params = new URLSearchParams({ sort: 'downloads', direction: '-1', limit: String(limit) });
    FIELDS.forEach(field => params.append('expand[]', field));
    return `https://huggingface.co/api/models?${params}`;
}

/** Map one API row to the canonical Model record. Pure. */
export function mapHuggingFaceModel(item: RawHuggingFaceModel): Model {
    const tags = item.tags || [];
    const url = `https://huggingface.co/${item.id}`;
    return {
        id: item.id,
        name: item.id,
        provider: item.author || (item.id.includes('/') ? item.id.split('/')[0] : null),
        domain: determineDomain(tags),
        source: SOURCE,
        url,
        repo: url,
        license: licenseInfoFrom(inferLicenseFromTags(tags)),
        downloads: item.downloads ?? null,
        updated_at: normalizeDate(item.lastModified),
        release_date: normalizeDate(item.createdAt),
        tags: item.pipeline_tag ? [...tags, `task:${item.pipeline_tag}`] : tags,
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        parameters: inferParametersFromNameTags(item.id, tags) || null,
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Open Source',
        usage_restrictions: [],
        analytics: { likes: item.likes || 0, downloads: item.downloads || 0 },
        pricing: [],
    };
}

export async function fetchHuggingFaceModels(cap = MODEL_CAP, callbacks?: SyncCallbacks): Promise<SyncResult> {
    const signal = callbacks?.abortSignal;
    const parts = trackParts();
    // By id: the order can change between two pages, which repeats a model.
    const models = new Map<string, Model>();
    const visited = new Set<string>();
    let url: string | undefined = huggingFaceListUrl(Math.min(cap, PAGE_SIZE));

    while (url && models.size < cap && !visited.has(url)) {
        const pageUrl: string = url;
        visited.add(pageUrl);
        const page = await parts.attempt(() =>
            withRateLimitRetry(() => fetchSourcePage<unknown>(pageUrl, { signal }), signal));
        if (!page) break;
        const rows = requireList<RawHuggingFaceModel>(page.data, SOURCE);
        for (const row of rows) if (row?.id && !models.has(row.id)) models.set(row.id, mapHuggingFaceModel(row));
        callbacks?.onLog?.(`[HuggingFace] ${models.size} models so far`);

        url = page.nextUrl;
        if (!url && rows.length === PAGE_SIZE && models.size < cap) {
            parts.note(`${SOURCE} gave no next page after ${models.size} models, so the list may be short.`);
        }
    }

    if (!models.size && !parts.failed) throw new Error(`${SOURCE} returned no models.`);
    logger.info(`[HuggingFace] Processed ${models.size} models in ${visited.size} pages`);
    return toSyncResult(Array.from(models.values()).slice(0, cap), parts.finish(models.size));
}

export const huggingFaceFetcher: Fetcher = {
    id: 'huggingface',
    name: 'HuggingFace',
    isEnabled: (options: SyncOptions) => options.dataSources?.huggingface === true,
    fetch: (_options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> => fetchHuggingFaceModels(MODEL_CAP, callbacks),
};

/** Backward compatibility export */
export function fetchHuggingFaceRecent(limit = MODEL_CAP): Promise<SyncResult> {
    return fetchHuggingFaceModels(limit);
}
