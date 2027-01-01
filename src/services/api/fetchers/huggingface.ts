/**
 * Hugging Face models fetcher: the most downloaded models, up to MODEL_CAP, plus the most
 * downloaded decision models. Those are new and small, so few of them reach the first list.
 *
 * The API returns at most 1000 models per page, whatever `limit` says, and names the next page
 * in the Link header. `expand[]` replaces the default fields, so every field we read is listed;
 * without it `lastModified` is never sent.
 * The licence tag is only "other" for a named licence. Its name is in the model card, which is
 * too large to ask for on every row (4 MB a page), so a second short list gets those alone.
 * Limit: 500 requests per 5 minutes. A full pull needs 13.
 */

import { isHubStartDate } from '../../../utils/sourceCleanup';
import { LicenseInfo, Model } from '../../../types';
import { loggers } from '../../../utils/logger';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../sync/SyncTypes';
import { normalizeDate, inferLicenseFromTags, determineDomain, domainFromTask, licenseInfoFrom, modelSize, type PublishedWeights } from '../utils';
import { fetchSourcePage, withRateLimitRetry } from '../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../utils/source-result';

const logger = loggers.sync;
const SOURCE = 'HuggingFace';
const PAGE_SIZE = 1000;
const MODEL_CAP = 10_000;
const DECISION_TAG = 'decision-model';
const DECISION_CAP = 1000;
const FIELDS = ['author', 'createdAt', 'downloads', 'lastModified', 'likes', 'pipeline_tag', 'safetensors', 'tags'];
const NAMED_LICENSE_PAGES = 2;

export interface RawHuggingFaceModel {
    id: string;
    author?: string | null;
    createdAt?: string | null;
    lastModified?: string | null;
    downloads?: number | null;
    likes?: number | null;
    pipeline_tag?: string | null;
    tags?: string[] | null;
    safetensors?: PublishedWeights | null;
    cardData?: { license_name?: unknown; license_link?: unknown } | null;
}

/** The licence of a row: its tag, or the name on the model card when the tag says "other". Pure. */
export function huggingFaceLicense({ id, tags, cardData }: RawHuggingFaceModel): LicenseInfo {
    const tagged = inferLicenseFromTags(tags || []);
    const name = typeof cardData?.license_name === 'string' ? cardData.license_name.trim() : '';
    if (!name || (tagged && tagged.toLowerCase() !== 'other')) return licenseInfoFrom(tagged);
    const link = typeof cardData?.license_link === 'string' ? cardData.license_link.trim() : '';
    const file = /^[\w][\w.-]*$/.test(link) ? `https://huggingface.co/${id}/blob/main/${link}` : null;
    return licenseInfoFrom(name, /^https:\/\//i.test(link) ? link : file);
}

export function huggingFaceListUrl(limit = PAGE_SIZE, tag?: string, fields = FIELDS): string {
    const params = new URLSearchParams({ sort: 'downloads', direction: '-1', limit: String(limit) });
    if (tag) params.set('filter', tag);
    fields.forEach(field => params.append('expand[]', field));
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
        domain: domainFromTask(item.pipeline_tag, item.id, tags) ?? determineDomain(tags),
        source: SOURCE,
        url,
        repo: url,
        license: huggingFaceLicense(item),
        downloads: item.downloads ?? null,
        updated_at: normalizeDate(item.lastModified),
        release_date: isHubStartDate(item.createdAt) ? null : normalizeDate(item.createdAt),
        tags: item.pipeline_tag ? [...tags, `task:${item.pipeline_tag}`] : tags,
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        parameters: modelSize(item.id, tags, item.safetensors),
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Open Source',
        usage_restrictions: [],
        analytics: { likes: item.likes || 0, downloads: item.downloads || 0 },
        pricing: [],
    };
}

type Parts = ReturnType<typeof trackParts>;

/** Licences with a name of their own, by model id, for the most downloaded models that have one. */
async function fetchNamedLicenses(parts: Parts, signal?: AbortSignal): Promise<Map<string, LicenseInfo>> {
    const named = new Map<string, LicenseInfo>();
    let url: string | undefined = huggingFaceListUrl(PAGE_SIZE, 'license:other', ['cardData']);
    for (let page = 0; url && page < NAMED_LICENSE_PAGES; page++) {
        const pageUrl: string = url;
        const answer = await parts.attempt(() => withRateLimitRetry(() => fetchSourcePage<unknown>(pageUrl, { signal }), signal));
        if (!answer) break;
        for (const row of requireList<RawHuggingFaceModel>(answer.data, SOURCE)) {
            if (row?.id && row.cardData?.license_name) named.set(row.id, huggingFaceLicense(row));
        }
        url = answer.nextUrl;
    }
    return named;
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
    const popular = Array.from(models.values()).slice(0, cap);

    const decisionUrl = huggingFaceListUrl(DECISION_CAP, DECISION_TAG);
    const decisionPage = await parts.attempt(() =>
        withRateLimitRetry(() => fetchSourcePage<unknown>(decisionUrl, { signal }), signal));
    const known = new Set(popular.map(model => model.id));
    const decisions = decisionPage
        ? requireList<RawHuggingFaceModel>(decisionPage.data, SOURCE).filter(row => row?.id && !known.has(row.id)).map(mapHuggingFaceModel)
        : [];
    const named = popular.length > 0 ? await fetchNamedLicenses(parts, signal) : new Map<string, LicenseInfo>();
    const found = [...popular, ...decisions].map(model => {
        const license = named.get(model.id);
        return license ? { ...model, license } : model;
    });

    if (!found.length && !parts.failed) throw new Error(`${SOURCE} returned no models.`);
    logger.info(`[HuggingFace] Processed ${found.length} models in ${visited.size + 1} pages`);
    return toSyncResult(found, parts.finish(found.length));
}

export const huggingFaceFetcher: Fetcher = {
    id: 'huggingface',
    name: 'HuggingFace',
    isEnabled: (options: SyncOptions) => options.dataSources?.huggingface === true,
    fetch: (_options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> => fetchHuggingFaceModels(MODEL_CAP, callbacks),
};
