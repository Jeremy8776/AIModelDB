/**
 * Civitai fetcher, on the public REST API (no key).
 *
 * Docs: https://developer.civitai.com/site/reference/models. Pages follow `metadata.nextCursor`;
 * page numbers stop at 1000 items. Civitai answers 451 in some countries, which is reported as
 * such. There is no fallback list: a sync that got nothing must say so.
 */

import { Domain, LicenseInfo, Model } from '../../../../types';
import type { SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate } from '../../utils';
import { fetchSourceJson, SourceHttpError, withRateLimitRetry } from '../../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../../utils/source-result';

const API_URL = 'https://civitai.com/api/v1/models';
const SOURCE = 'Civitai';
const PAGE_SIZE = 100;
const MODEL_CAP = 1000;
const MAX_IMAGES = 5;

export interface CivitaiModel {
    id: number;
    name: string;
    description?: string | null;
    type?: string;
    nsfw?: boolean;
    tags?: string[];
    mode?: string | null;                 // "Archived" or "TakenDown"
    creator?: { username?: string | null } | null;
    stats?: { downloadCount?: number; thumbsUpCount?: number; commentCount?: number } | null;
    allowNoCredit?: boolean;
    allowCommercialUse?: string | string[] | null;
    allowDerivatives?: boolean;
    allowDifferentLicense?: boolean;
    modelVersions?: {
        name?: string;
        baseModel?: string | null;
        publishedAt?: string | null;
        images?: { url?: string; type?: string }[];
    }[];
}

interface CivitaiResponse {
    items?: unknown;
    metadata?: { nextCursor?: string | number | null };
}

const LORA_TYPES = new Set(['LORA', 'LoCon', 'DoRA']);

function civitaiDomain(raw: CivitaiModel): Domain {
    if (raw.type && LORA_TYPES.has(raw.type)) return 'LoRA';
    if (raw.type === 'Upscaler') return 'Upscaler';
    return /video|\bwan\b|hunyuan ?video|ltx/i.test(raw.modelVersions?.[0]?.baseModel || '') ? 'VideoGen' : 'ImageGen';
}

/** "{Image,RentCivit}" (a Postgres array as text) or a real array, as a list. */
function commercialRights(value: CivitaiModel['allowCommercialUse']): string[] {
    const list = Array.isArray(value) ? value : (value || '').replace(/[{}"]/g, '').split(',');
    return list.map(v => v.trim()).filter(v => v && v !== 'None');
}

/**
 * The creator's permissions. Civitai sells rights one by one (images, renting, selling the
 * model), so commercial use counts as allowed only when images may be sold, and the notes name
 * the exact rights. Without the field the licence is unknown.
 */
function civitaiLicense(raw: CivitaiModel): LicenseInfo {
    const known = raw.allowCommercialUse != null;
    const rights = commercialRights(raw.allowCommercialUse);
    return {
        name: known ? 'Civitai creator permissions' : 'Unknown',
        type: known && !rights.length ? 'Non-Commercial' : 'Custom',
        commercial_use: rights.includes('Image') || rights.includes('Sell'),
        attribution_required: raw.allowNoCredit === false,
        share_alike: raw.allowDifferentLicense === false,
        copyleft: false,
        ...(known ? { notes: `Commercial rights: ${rights.join(', ') || 'none'}. The base model's licence also applies.` } : {}),
    };
}

/** Plain text of the HTML description. DOMParser does not run scripts or load images. */
function plainText(html?: string | null): string | null {
    if (!html) return null;
    const text = new DOMParser().parseFromString(html.replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, ' $&'), 'text/html').body.textContent || '';
    return text.replace(/\s+/g, ' ').trim().slice(0, 2000) || null;
}

/** Map one API item to the canonical Model record. Pure. */
export function mapCivitaiModel(raw: CivitaiModel): Model {
    const versions = raw.modelVersions || [];
    const dates = versions.map(v => normalizeDate(v.publishedAt)).filter((d): d is string => d !== null).sort();
    const baseModel = versions[0]?.baseModel;
    const images = versions.flatMap(v => v.images || [])
        .filter(image => image.url && image.type !== 'video').map(image => image.url!).slice(0, MAX_IMAGES);
    const downloads = raw.stats?.downloadCount ?? null;
    return {
        // The colon keeps real ids apart from the old invented "civitai-..." records.
        id: `civitai:${raw.id}`,
        name: raw.name,
        description: plainText(raw.description),
        provider: raw.creator?.username || 'Civitai Community',
        domain: civitaiDomain(raw),
        source: SOURCE,
        url: `https://civitai.com/models/${raw.id}`,
        repo: null,
        license: civitaiLicense(raw),
        pricing: [],
        updated_at: dates[dates.length - 1] ?? null,
        release_date: dates[0] ?? null,
        tags: Array.from(new Set([
            ...(raw.tags || []),
            ...(raw.type ? [raw.type.toLowerCase()] : []),
            ...(baseModel ? [`base:${baseModel}`] : []),
            ...(raw.nsfw ? ['nsfw'] : []),
        ])),
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Community',
        usage_restrictions: raw.allowDerivatives === false ? ['No derivatives'] : [],
        hosting: { weights_available: raw.mode !== 'Archived', api_available: false, on_premise_friendly: true },
        downloads,
        analytics: { downloads: downloads ?? 0, likes: raw.stats?.thumbsUpCount ?? 0 },
        ...(images.length ? { images } : {}),
    };
}

/** The most downloaded models, up to `cap`. */
export async function fetchCivitai(abortSignal?: AbortSignal, cap = MODEL_CAP): Promise<SyncResult> {
    const parts = trackParts();
    const models = new Map<string, Model>();
    const seenCursors = new Set<string>();
    let cursor: string | undefined;

    while (models.size < cap) {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE), sort: 'Most Downloaded', period: 'AllTime' });
        if (cursor) params.set('cursor', cursor);
        const page = await parts.attempt(() => withRateLimitRetry(
            () => fetchSourceJson<CivitaiResponse>(`${API_URL}?${params}`, { signal: abortSignal }), abortSignal));
        if (!page) break;
        for (const item of requireList<CivitaiModel>(page.items, SOURCE)) {
            if (!item?.id || !item.name || item.mode === 'TakenDown') continue;
            const model = mapCivitaiModel(item);
            models.set(model.id, model);
        }
        const next = page.metadata?.nextCursor;
        if (next == null || next === '' || seenCursors.has(String(next))) break;
        cursor = String(next);
        seenCursors.add(cursor);
    }

    try {
        return toSyncResult(Array.from(models.values()).slice(0, cap), parts.finish(models.size));
    } catch (err) {
        if (err instanceof SourceHttpError && err.status === 451) {
            throw new SourceHttpError('Civitai is blocked in your region (451). You can switch this source off in Settings.', { status: 451 });
        }
        throw err;
    }
}

/**
 * Records the old fetcher made up when Civitai could not be reached. They describe no real
 * page: the names, numbers and links were constants in the code.
 */
const INVENTED: Record<string, string> = {
    'civitai-realistic-vision': 'Realistic Vision v6.0',
    'civitai-dreamshaper': 'DreamShaper v8',
    'civitai-detail-tweaker': 'Detail Tweaker LoRA',
};

/** True for exactly those three records, by id and name together. Never true for a synced model. */
export function isInventedCivitaiModel(model: Pick<Model, 'id' | 'name'>): boolean {
    return Object.prototype.hasOwnProperty.call(INVENTED, model.id) && INVENTED[model.id] === model.name;
}
