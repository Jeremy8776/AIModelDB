/**
 * Artificial Analysis fetcher, API V2.
 *
 * Spec: https://artificialanalysis.ai/api-reference (OpenAPI). Auth: `x-api-key`.
 * Each list has a `/free` address that accepts any key and says which tier the key has. The
 * plain address holds more fields and answers 403 to a Free key. So we ask `/free` first and
 * move to the plain addresses only for a paid key.
 * The daily quota is small (100 requests on Free), so a rejected key or a spent quota on the
 * first request stops the whole source.
 */

import { Model } from '../../../types';
import type { SyncResult } from '../../sync/SyncTypes';
import { fetchSourceJson, SourceHttpError } from '../utils/source-http';
import { requireList, skipWithoutKey, toSyncResult, trackParts } from '../utils/source-result';
import {
    AA_SOURCE, bestRowPerModel, mapAaLanguageModel, mapAaMediaModel,
    type AaLanguageRow, type AaMediaKind, type AaMediaRow,
} from './artificial-analysis-mapper';

const BASE_URL = 'https://artificialanalysis.ai/api/v2';
const LANGUAGE_PATH = '/language/models';
const MAX_PAGES = 20;

export const AA_MEDIA_KINDS: AaMediaKind[] = [
    { path: '/media/text-to-image/models', label: 'Text to image', domain: 'ImageGen' },
    { path: '/media/image-editing/models', label: 'Image editing', domain: 'ImageGen' },
    { path: '/media/text-to-speech/models', label: 'Text to speech', domain: 'TTS' },
    { path: '/media/text-to-video/models', label: 'Text to video', domain: 'VideoGen' },
    { path: '/media/image-to-video/models', label: 'Image to video', domain: 'VideoGen' },
];

interface AaResponse {
    tier?: string;
    data?: unknown;
    pagination?: { has_more?: boolean };
}

const usable = <T extends { id?: unknown; name?: unknown }>(rows: T[]): T[] => rows.filter(row => row?.id && row?.name);

export async function fetchArtificialAnalysisIndex(apiKey?: string, abortSignal?: AbortSignal): Promise<SyncResult> {
    const key = (apiKey || '').trim();
    if (!key) return skipWithoutKey(AA_SOURCE);

    const get = (path: string) =>
        fetchSourceJson<AaResponse>(`${BASE_URL}${path}`, { headers: { 'x-api-key': key }, signal: abortSignal });
    const parts = trackParts();

    let first: AaResponse | undefined;
    try {
        first = await get(`${LANGUAGE_PATH}/free?page=1`);
    } catch (err) {
        if (!(err instanceof SourceHttpError) || [401, 403, 429].includes(err.status ?? 0)) throw err;
        await parts.attempt(() => Promise.reject(err));
    }
    const paid = first?.tier === 'pro' || first?.tier === 'commercial';

    /** Every page of the language list, starting from a page we may already have. */
    const languagePages = async (suffix: string, firstPage?: AaResponse): Promise<Model[]> => {
        const found: Model[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
            const data = (page === 1 && firstPage) || await parts.attempt(() => get(`${LANGUAGE_PATH}${suffix}?page=${page}`));
            if (!data) break;
            found.push(...usable(requireList<AaLanguageRow>(data.data, AA_SOURCE)).map(mapAaLanguageModel));
            if (!data.pagination?.has_more) break;
        }
        return found;
    };

    const models: Model[] = [];
    if (first) {
        const detailed = paid ? await languagePages('') : [];
        models.push(...bestRowPerModel(detailed.length ? detailed : await languagePages('/free', first)));
    }
    for (const kind of AA_MEDIA_KINDS) {
        const rows = await parts.attempt(async () =>
            requireList<AaMediaRow>((await get(`${kind.path}${paid ? '' : '/free'}`)).data, AA_SOURCE));
        models.push(...bestRowPerModel(usable(rows || []).map(row => mapAaMediaModel(row, kind))));
    }
    return toSyncResult(models, parts.finish(models.length));
}
