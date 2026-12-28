/**
 * Replicate fetcher.
 *
 * Source: https://api.replicate.com/v1/models. Needs an API token, sent as a bearer token.
 * Shape: { next, previous, results: [{ url, owner, name, description, visibility, github_url,
 *         license_url, run_count, latest_version: { created_at } }] }.
 *
 * Runs are not downloads, so `run_count` goes in `analytics`. `next` is followed only while it
 * stays on Replicate's own address, because the token is sent with it.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate } from '../../utils/date-utils';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { withRateLimitRetry } from '../../utils/source-http';
import { requireList, skipWithoutKey, toSyncResult, trackParts } from '../../utils/source-result';
import { fetchProviderJson, inferDomainFromId, namespacedId } from './_shared';

const MODELS_URL = 'https://api.replicate.com/v1/models';
const SOURCE = 'Replicate';
/** The catalogue is far larger. The API lists the most recently updated models first. */
const CAP = 1000;

export interface ReplicateModel {
    owner: string;
    name: string;
    url?: string;
    description?: string | null;
    visibility?: string;
    github_url?: string | null;
    license_url?: string | null;
    run_count?: number;
    latest_version?: { created_at?: string } | null;
}

/** Map one API row to the canonical Model record. Pure. */
export function mapReplicateModel(raw: ReplicateModel): Model {
    const ref = `${raw.owner}/${raw.name}`;
    const links = [
        ...(raw.github_url ? [{ label: 'Code', url: raw.github_url }] : []),
        ...(raw.license_url ? [{ label: 'Licence', url: raw.license_url }] : []),
    ];
    return {
        id: namespacedId('replicate', ref.toLowerCase()),
        name: raw.name,
        description: raw.description || null,
        provider: raw.owner,
        domain: inferDomainFromId(`${raw.name} ${raw.description || ''}`, 'Other'),
        source: SOURCE,
        url: raw.url || `https://replicate.com/${ref}`,
        repo: null,
        links: links.length ? links : undefined,
        license: UNKNOWN_LICENSE,
        pricing: [],
        updated_at: normalizeDate(raw.latest_version?.created_at),
        release_date: null,
        tags: ['api'],
        parameters: null,
        context_window: null,
        indemnity: 'None',
        data_provenance: null,
        usage_restrictions: [],
        hosting: { weights_available: false, api_available: true, on_premise_friendly: false },
        downloads: null,
        analytics: { runs: raw.run_count ?? 0 },
    };
}

export const replicateFetcher: Fetcher = {
    id: 'replicate',
    name: SOURCE,
    isEnabled: (options: SyncOptions) => options.dataSources?.replicate === true && !!options.replicateApiKey?.trim(),
    async fetch(options, callbacks): Promise<SyncResult> {
        const token = options.replicateApiKey?.trim();
        if (!token) return skipWithoutKey(SOURCE);
        const signal = callbacks?.abortSignal;
        const parts = trackParts(callbacks?.onLog);
        const models = new Map<string, Model>();
        const visited = new Set<string>();
        let url: string | undefined = MODELS_URL;

        while (url && models.size < CAP && !visited.has(url)) {
            const pageUrl: string = url;
            visited.add(pageUrl);
            const page: { next?: string | null; rows: ReplicateModel[] } | undefined = await parts.attempt(async () => {
                const answer = await withRateLimitRetry(() => fetchProviderJson<{ next?: string | null; results?: unknown }>(
                    pageUrl, { Authorization: `Bearer ${token}` }, signal), signal);
                return { next: answer?.next, rows: requireList<ReplicateModel>(answer?.results, SOURCE) };
            });
            if (!page) break;
            const usable = (row: ReplicateModel) => row?.owner && row.name && row.visibility !== 'private';
            for (const model of parts.mapEach(page.rows, row => (usable(row) ? mapReplicateModel(row) : null))) models.set(model.id, model);
            url = page.next?.startsWith(`${MODELS_URL}?`) ? page.next : undefined;
        }
        const found = Array.from(models.values()).slice(0, CAP);
        if (models.size > CAP || (models.size === CAP && url && !visited.has(url))) {
            parts.limit(`${SOURCE} lists more than the ${CAP.toLocaleString('en-GB')} models read in one sync, so the list is not complete.`);
        }
        return toSyncResult(found, parts.finish(found.length));
    },
};
