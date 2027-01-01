/**
 * Ollama Library fetcher. There is no API, so it reads the website (see ollama-parse).
 *
 * The library page is one request and holds almost everything, so its records go on at once. The
 * context window is only on the model's own page, and the licence only on the page of its default
 * variant. Those are two requests a model, about two minutes for the whole library, so they are read
 * as `details` while the sync goes on, and an incremental sync reads them only for models that
 * changed since the last successful pull.
 */

import { Model } from '../../../../types';
import { loggers } from '../../../../utils/logger';
import { Fetcher, SyncOptions, SyncCallbacks, SyncResult } from '../../../sync/SyncTypes';
import { commitSourceSync, planSourceSync } from '../../../sync/syncCursor';
import { fetchSourceText } from '../../utils/source-http';
import { toSyncResult, trackParts } from '../../utils/source-result';
import { parseOllamaDetail, parseOllamaLibrary, parseOllamaLicenseFiles, withOllamaDetail } from './ollama-parse';

const logger = loggers.sync;
const LIBRARY_URL = 'https://ollama.com/library';
const CURSOR_ID = 'ollama-library';
const BATCH_SIZE = 10;

/** When the model changed. A model without a date counts as changed, so it is never skipped. */
const changedAt = (model: Model) => (model.updated_at ? Date.parse(model.updated_at) : Number.MAX_VALUE);

export const ollamaLibraryFetcher: Fetcher = {
    id: 'ollamaLibrary',
    name: 'Ollama Library',
    isEnabled: (options: SyncOptions) => options.dataSources?.ollamaLibrary === true,

    async fetch(options: SyncOptions, callbacks?: SyncCallbacks): Promise<SyncResult> {
        const signal = callbacks?.abortSignal;
        const startedAt = Date.now();
        const html = await fetchSourceText(LIBRARY_URL, { signal });
        const { load } = await import('cheerio');
        const listed = parseOllamaLibrary(html, load);
        if (!listed.length) throw new Error('The Ollama Library page has changed, so no models could be read from it.');

        const plan = planSourceSync(CURSOR_ID, { fullRefresh: options.fullRefresh });
        const cutoff = plan.cutoffMs;
        const toFetch = cutoff === null
            ? listed
            : listed.filter(m => changedAt(m) >= cutoff).sort((a, b) => changedAt(b) - changedAt(a));
        callbacks?.onLog?.(cutoff === null
            ? `[Ollama] Full sync (${plan.reason}): ${listed.length} models`
            : `[Ollama] Incremental sync (${plan.reason}): ${toFetch.length} of ${listed.length} models changed`);

        const readDetails = async (): Promise<SyncResult> => {
            const parts = trackParts();
            const models: Model[] = [];
            let read = 0;
            let withContext = 0;
            for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
                const batch = await Promise.all(toFetch.slice(i, i + BATCH_SIZE).map(async (model) => {
                    const page = await parts.attempt(() => fetchSourceText(model.url!, { signal }));
                    if (page === undefined) return model; // still useful without its context window
                    const detail = parseOllamaDetail(page, load);
                    read++;
                    if (detail.context) withContext++;
                    const variantPage = detail.variant
                        ? await parts.attempt(() => fetchSourceText(new URL(detail.variant!, LIBRARY_URL).href, { signal }))
                        : undefined;
                    return withOllamaDetail(model, detail, variantPage === undefined ? [] : parseOllamaLicenseFiles(variantPage, load));
                }));
                models.push(...batch);
                callbacks?.onLog?.(`[Ollama] Read ${models.length} of ${toFetch.length} model pages`);
                callbacks?.onProgress?.({ current: models.length, total: toFetch.length, source: 'Ollama Library', statusMessage: 'Fetching details...' });
            }
            if (read > 0 && withContext === 0) parts.note('The Ollama model pages have changed, so context windows could not be read.');

            const warnings = parts.finish(models.length);
            if (!parts.failed) commitSourceSync(CURSOR_ID, plan, startedAt, signal);
            logger.info(`[Ollama] Read the pages of ${read} models`);
            return toSyncResult(models, warnings);
        };
        return { ...toSyncResult(toFetch), details: readDetails };
    }
};
