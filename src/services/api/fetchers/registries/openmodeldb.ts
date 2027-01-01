/**
 * OpenModelDB fetcher: upscaling and image restoration models, one JSON file per model in the
 * project's GitHub repository. The file list holds a hash of each file, so an incremental sync reads
 * only the files that are new or changed.
 */

import { Model } from '../../../../types';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { commitSourceSync, planSourceSync } from '../../../sync/syncCursor';
import { loadEntityList, saveEntityList } from '../../../storage/entityStorage';
import { normalizeDate, licenseInfoFrom } from '../../utils';
import { fetchSourceJson, sleep } from '../../utils/source-http';
import { requireList, toSyncResult, trackParts } from '../../utils/source-result';

const TREE_URL = 'https://api.github.com/repos/OpenModelDB/open-model-database/git/trees/main?recursive=1';
const RAW_URL = 'https://raw.githubusercontent.com/OpenModelDB/open-model-database/main/';
const FOLDER = 'data/models/';
const BATCH_SIZE = 50;
const CURSOR_ID = 'openmodeldb';
/** The hashes of the files read so far. */
const HASHES_KEY = 'openModelDbHashes';

export interface RawOpenModel {
    name?: string;
    author?: string | string[];
    license?: string | null;
    tags?: string[];
    description?: string;
    date?: string;
    architecture?: string;
    scale?: number | string;
    repo?: string;
    parameters?: string;
}

/** Map one model file to the canonical Model record. Pure. */
export function mapOpenModel(modelId: string, item: RawOpenModel): Model {
    const name = item.name || modelId;
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const tagText = itemTags.join(' ').toLowerCase();
    const domain: Model['domain'] = tagText.includes('background')
        ? 'BackgroundRemoval'
        : /restoration|denoise|compression/.test(tagText) ? 'Other' : 'Upscaler';
    const author = Array.isArray(item.author) ? item.author.join(', ') : item.author;

    return {
        id: `openmodeldb-${modelId}`,
        name,
        description: item.description || `${name} - AI upscaling model`,
        provider: author || 'OpenModelDB Community',
        domain,
        source: 'OpenModelDB',
        url: `https://openmodeldb.info/models/${modelId}`,
        repo: item.repo || null,
        license: licenseInfoFrom(item.license),
        tags: [
            ...(item.architecture ? [item.architecture] : []),
            ...(item.scale ? [`${item.scale}x`] : []),
            ...itemTags,
        ],
        hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
        updated_at: normalizeDate(item.date),
        release_date: normalizeDate(item.date),
        parameters: item.parameters || null,
        context_window: null,
        indemnity: 'None',
        data_provenance: 'Open Source',
        usage_restrictions: [],
        analytics: item.scale ? { scale: parseInt(String(item.scale), 10) || item.scale } : undefined,
    };
}

export const openModelDBFetcher: Fetcher = {
    id: 'openmodeldb',
    name: 'OpenModelDB',
    isEnabled: (options: SyncOptions) => options.dataSources?.openmodeldb === true,

    async fetch(options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        const signal = callbacks?.abortSignal;
        const token = options.gitHubToken?.trim();
        const listing = await fetchSourceJson<{ tree?: unknown }>(TREE_URL, {
            signal,
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const listed = requireList<{ path: string; sha?: string }>(listing?.tree, 'OpenModelDB')
            .filter(({ path }) => path.startsWith(FOLDER) && path.endsWith('.json'));
        if (!listed.length) throw new Error('OpenModelDB answered, but its model folder is empty or has moved.');

        const startedAt = Date.now();
        const plan = planSourceSync(CURSOR_ID, { fullRefresh: options.fullRefresh });
        const known = new Set(plan.mode === 'full' ? [] : await loadEntityList(HASHES_KEY).catch(() => null) ?? []);
        const files = listed.filter(({ sha }) => !sha || !known.has(sha)).map(({ path }) => path);
        callbacks?.onLog?.(`[OpenModelDB] ${files.length} of ${listed.length} models are new or changed`);

        const models: Model[] = [];
        const parts = trackParts();
        for (let i = 0; i < files.length; i += BATCH_SIZE) {
            const batch = await Promise.all(files.slice(i, i + BATCH_SIZE).map(path => parts.attempt(async () =>
                mapOpenModel(path.slice(FOLDER.length, -'.json'.length), await fetchSourceJson<RawOpenModel>(RAW_URL + path, { signal })))));
            models.push(...batch.filter((m): m is Model => m !== undefined));
            callbacks?.onLog?.(`[OpenModelDB] Read ${Math.min(i + BATCH_SIZE, files.length)} of ${files.length} models`);
            if (i + BATCH_SIZE < files.length) await sleep(100, signal);
        }
        const warnings = parts.finish(models.length);
        if (!parts.failed && !signal?.aborted) {
            await saveEntityList(HASHES_KEY, listed.map(({ sha }) => sha).filter(Boolean)).catch(() => undefined);
            commitSourceSync(CURSOR_ID, plan, startedAt, signal);
        }
        return toSyncResult(models, warnings);
    }
};
