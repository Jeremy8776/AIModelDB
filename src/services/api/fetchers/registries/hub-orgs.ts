/**
 * Vendor catalogues that are published as an organisation on Hugging Face:
 * Qualcomm AI Hub (`qualcomm`) and Apple's Core ML models (`apple`, tag `coreml`).
 *
 * The main Hugging Face source reads only the most downloaded models, and most of these are
 * not among them. The records keep "HuggingFace" as their source: the data and the download
 * count come from there, and a second name would add the same downloads twice (downloadStats).
 */

import { Fetcher, SyncOptions, SyncResult } from '../../../sync/SyncTypes';
import { fetchSourcePage, withRateLimitRetry } from '../../utils/source-http';
import { requireList, toSyncResult } from '../../utils/source-result';
import { huggingFaceListUrl, mapHuggingFaceModel, RawHuggingFaceModel } from '../huggingface';

/**
 * Qualcomm tags models by where they are used, so "robotics" sits on face and object
 * detectors too, and the classifier reads that tag as a robot policy. It counts only when
 * robotics is also the model's task. Exported for tests.
 */
export function withoutUsageTags(row: RawHuggingFaceModel): RawHuggingFaceModel {
    if (!row.pipeline_tag || row.pipeline_tag === 'robotics') return row;
    return { ...row, tags: row.tags?.filter(tag => tag !== 'robotics') };
}

// shortcut: one page of 1,000. Qualcomm has about 300 models and Apple 40; add paging when one nears it.
const PAGE_LIMIT = 1000;

function hubOrgFetcher(key: string, name: string, author: string, tag?: string): Fetcher {
    return {
        id: key,
        name,
        isEnabled: (options: SyncOptions) => options.dataSources?.[key] === true,
        async fetch(_options, callbacks): Promise<SyncResult> {
            const signal = callbacks?.abortSignal;
            const url = `${huggingFaceListUrl(PAGE_LIMIT, tag)}&author=${author}`;
            const page = await withRateLimitRetry(() => fetchSourcePage<unknown>(url, { signal }), signal);
            const models = requireList<RawHuggingFaceModel>(page.data, name)
                .filter(row => row?.id)
                .map(row => mapHuggingFaceModel(withoutUsageTags(row)))
                .map(model => ({ ...model, tags: Array.from(new Set([...(model.tags || []), key])) }));
            return toSyncResult(models, page.nextUrl
                ? [`${name} has more than the ${PAGE_LIMIT.toLocaleString('en-GB')} models read in one sync, so the list is not complete.`] : []);
        },
    };
}

export const qualcommAiHubFetcher = hubOrgFetcher('qualcomm-ai-hub', 'Qualcomm AI Hub', 'qualcomm');
export const appleCoreMlFetcher = hubOrgFetcher('apple-coreml', 'Apple Core ML Models', 'apple', 'coreml');
