/**
 * Kaggle Models fetcher, and TensorFlow Hub, which moved to Kaggle.
 *
 * Source: https://www.kaggle.com/api/v1/models/list (public, no key).
 * Shape: { models: [{ ref, title, subtitle, author, tags, instances: [{ framework,
 *         licenseName }], voteCount, updateTime, url }], nextPageToken }.
 *
 * - A page holds at most 50 models, whatever `pageSize` says, and is about 3 MB because every
 *   version comes with its full text. Hence the caps.
 * - Only rows from organisations are kept. Personal accounts hold mostly copies and course work.
 * - Kaggle gives votes but no download count.
 * - TensorFlow Hub reads the two owners its models moved to, and keeps the TensorFlow ones.
 *   The ids are the same as those of the Kaggle source, so a model in both is one record.
 */

import { LicenseInfo, Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate } from '../../utils/date-utils';
import { isKaggleOrganizationImage, isKaggleUpload, KAGGLE_ORGANIZATION_TAG } from '../../../../utils/sourceCleanup';
import { determineDomain } from '../../utils/domain-utils';
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../../utils/license-utils';
import { withRateLimitRetry } from '../../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../../utils/source-result';
import { fetchProviderJson, inferDomainFromId, namespacedId } from '../providers/_shared';

const LIST_URL = 'https://www.kaggle.com/api/v1/models/list';
const PAGE_SIZE = 50;
const SOURCE = 'Kaggle';
const KAGGLE_CAP = 500;
const TF_HUB_OWNERS = ['google', 'tensorflow'];
const TF_HUB_CAP_PER_OWNER = 250;

export interface KaggleModel {
    ref: string;                     // "google/gemma"
    title?: string;
    subtitle?: string;
    author?: string;
    authorImageUrl?: string;
    isPrivate?: boolean;
    tags?: { name?: string; ref?: string }[];
    instances?: { framework?: string; licenseName?: string }[];
    voteCount?: number;
    updateTime?: string;
    url?: string;
}

interface KaggleResponse {
    models?: unknown;
    nextPageToken?: string;
}

const distinct = (values: (string | undefined)[]): string[] =>
    Array.from(new Set(values.map(v => v?.trim()).filter((v): v is string => !!v)));

/** Kaggle writes task tags as plain words ("image classification"). */
function kaggleDomain(name: string, tags: string[]): Model['domain'] {
    const domain = determineDomain(tags.map(tag => tag.toLowerCase().replace(/\s+/g, '-')));
    if (domain !== 'Other') return domain;
    const words = tags.join(' ').toLowerCase();
    if (/\b(embedding|sentence similarity)/.test(words)) return 'Embedding';
    if (/\bimage (generat|style transfer)/.test(words)) return 'ImageGen';
    if (/\b(image|object detection|pose detection|segmentation|classification)\b/.test(words)) return 'Classifier';
    if (/\b(audio|speech)\b/.test(words)) return 'Audio';
    const byName = inferDomainFromId(name, 'Other');
    return byName === 'Other' && /\btext\b/.test(words) && !/embed/i.test(`${name} ${words}`) ? 'LLM' : byName;
}

/** Kaggle spells licences out: "Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)". */
function kaggleLicense(name: string): LicenseInfo {
    if (/^(other|unknown)\b/i.test(name)) return UNKNOWN_LICENSE;
    if (/^CC0\b/i.test(name)) return licenseInfoFrom('CC0-1.0');
    const cc = name.match(/\((CC BY[^)]*)\)/i);
    return licenseInfoFrom(cc ? cc[1].trim().replace(/\s+/g, '-') : name);
}

/** Map one API row to the canonical Model record. Pure. */
export function mapKaggleModel(raw: KaggleModel): Model {
    const tags = distinct((raw.tags || []).map(tag => tag.name || tag.ref));
    const frameworks = distinct((raw.instances || []).map(instance => instance.framework));
    // Versions of one model can have different licences. Then no single one is true for the record.
    const licenses = distinct((raw.instances || []).map(instance => instance.licenseName));

    // The merge compares only what follows a slash, and "mask_rcnn/resnet" is not "faster_rcnn/resnet".
    const name = (raw.title || raw.ref.split('/').pop() || raw.ref).replace(/\s*\/\s*/g, ' ');

    return {
        id: namespacedId('kaggle', raw.ref.toLowerCase()),
        name,
        description: raw.subtitle?.trim() || null,
        provider: raw.author || raw.ref.split('/')[0],
        domain: kaggleDomain(name, tags),
        source: SOURCE,
        url: raw.url || `https://www.kaggle.com/models/${raw.ref}`,
        repo: null,
        license: licenses.length === 1 ? kaggleLicense(licenses[0]) : UNKNOWN_LICENSE,
        pricing: [],
        updated_at: normalizeDate(raw.updateTime),
        release_date: null,
        tags: [...tags, ...(isKaggleOrganizationImage(raw.authorImageUrl) ? [KAGGLE_ORGANIZATION_TAG] : []), ...frameworks.map(framework => `framework:${framework}`)],
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: null,
        usage_restrictions: [],
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        downloads: null,
        analytics: { votes: raw.voteCount ?? 0 },
    };
}

export const isTensorFlowModel = (raw: KaggleModel): boolean =>
    (raw.instances || []).some(instance => /^(tensorflow|tflite|tfjs)/i.test(instance.framework || ''));

type Parts = ReturnType<typeof trackParts>;

/** The rows up to the cap, and whether the cap left some out. */
async function listKaggle(cap: number, parts: Parts, signal?: AbortSignal, owner?: string): Promise<{ rows: KaggleModel[]; capped: boolean }> {
    const rows: KaggleModel[] = [];
    let pageToken: string | undefined;
    do {
        const params = new URLSearchParams({ sortBy: 'downloadCount', pageSize: String(PAGE_SIZE) });
        if (owner) params.set('owner', owner);
        if (pageToken) params.set('pageToken', pageToken);
        const page = await parts.attempt(async () => {
            const answer = await withRateLimitRetry(() => fetchProviderJson<KaggleResponse>(`${LIST_URL}?${params}`, {}, signal), signal);
            return { found: requireList<KaggleModel>(answer?.models, SOURCE), next: answer.nextPageToken || undefined };
        });
        if (!page) {
            pageToken = undefined;
            break;
        }
        const { found, next } = page;
        rows.push(...found.filter(row => row?.ref && !row.isPrivate));
        pageToken = found.length > 0 && next !== pageToken ? next : undefined;
    } while (pageToken && rows.length < cap);
    return { rows: rows.slice(0, cap), capped: rows.length > cap || (rows.length === cap && !!pageToken) };
}

export const kaggleFetcher: Fetcher = {
    id: 'kaggle',
    name: 'Kaggle Models',
    isEnabled: (options: SyncOptions) => options.dataSources?.kaggle === true,
    async fetch(_options, callbacks): Promise<SyncResult> {
        const parts = trackParts(callbacks?.onLog);
        const { rows, capped } = await listKaggle(KAGGLE_CAP, parts, callbacks?.abortSignal);
        const models = parts.mapEach(rows, row => {
            const model = mapKaggleModel(row);
            return isKaggleUpload(model) ? null : model;
        });
        if (capped) parts.limit(`${SOURCE} lists more than the ${KAGGLE_CAP} models read in one sync, so the list is not complete.`);
        return toSyncResult(models, parts.finish(models.length));
    },
};

export const tensorFlowHubFetcher: Fetcher = {
    id: 'tensorflow-hub',
    name: 'TensorFlow Hub',
    isEnabled: (options: SyncOptions) => options.dataSources?.['tensorflow-hub'] === true,
    async fetch(_options, callbacks): Promise<SyncResult> {
        const parts = trackParts(callbacks?.onLog);
        const rows: KaggleModel[] = [];
        const cappedOwners: string[] = [];
        for (const owner of TF_HUB_OWNERS) {
            const list = await listKaggle(TF_HUB_CAP_PER_OWNER, parts, callbacks?.abortSignal, owner);
            rows.push(...list.rows);
            if (list.capped) cappedOwners.push(owner);
        }
        const models = parts.mapEach(rows, row => (isTensorFlowModel(row) ? mapKaggleModel(row) : null));
        if (cappedOwners.length > 0) {
            parts.limit(`Kaggle lists more than the ${TF_HUB_CAP_PER_OWNER} models read for ${cappedOwners.join(' and ')}, so the list is not complete.`);
        }
        return toSyncResult(models, parts.finish(models.length));
    },
};
